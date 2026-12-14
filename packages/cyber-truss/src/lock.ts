import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { TrussError } from './cli-error.js'
import {
	DECLARATION_PATH,
	type DeclaredPlugins,
	type DescriptorProblem,
	findDeclaration,
	isRecord,
	type RawDescriptors,
	type Route,
	readDeclaredPlugins,
	readInstalledDescriptors,
	resolveInstalled,
	sortProblems,
} from './plugins.js'

/**
 * The lock file: for each plugin the declaration uses, the version and route it resolved
 * by, a hash of its descriptor files, and a copy of those descriptors, so `truss` can run
 * with nothing installed. Only `truss sync` writes it; every other command reads it and
 * reports drift. See https://cyberuni.github.io/cyber-truss/model/declaration/#the-lock-file
 */

export const LOCK_PATH = '.agents/truss/lock.json'

const LOCKFILE_VERSION = 1

export interface LockEntry extends RawDescriptors {
	version: string
	route: Route
	descriptorHash: string
}

interface Lock {
	lockfileVersion: number
	plugins: Record<string, LockEntry>
}

type Change = 'added' | 'updated' | 'unchanged' | 'kept' | 'removed'

interface SyncResult {
	/** One line per plugin, in the lock or dropped from it. */
	changes: Array<{ plugin: string; change: Change }>
	problems: DescriptorProblem[]
	/** How many plugins the written lock holds; 0 when nothing was written. */
	locked: number
}

/**
 * A sha256 over the files under the plugin's `truss/` folder: a manifest of
 * `<sha256 of the file>  <path relative to the plugin root>` lines, sorted by path, is
 * hashed. Only descriptor files count, so every route gives the same value.
 */
export function hashDescriptorFiles(pluginDir: string): string {
	const files: string[] = []
	collect(join(pluginDir, 'truss'), 'truss', files)
	files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
	const manifest = files.map((rel) => `${sha256(readFileSync(join(pluginDir, rel)))}  ${rel}\n`).join('')
	return `sha256:${sha256(manifest)}`
}

function collect(dir: string, rel: string, files: string[]) {
	if (!existsSync(dir)) return
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = `${rel}/${entry.name}`
		if (entry.isDirectory()) collect(join(dir, entry.name), path, files)
		else if (entry.isFile()) files.push(path)
	}
}

function sha256(data: string | Buffer): string {
	return createHash('sha256').update(data).digest('hex')
}

/** The lock beside the declaration, or `undefined` when there is none yet. */
export function readLock(root: string): Lock | undefined {
	const file = join(root, LOCK_PATH)
	if (!existsSync(file)) return undefined
	let raw: unknown
	try {
		raw = JSON.parse(readFileSync(file, 'utf8'))
	} catch (cause) {
		throw new TrussError(`cannot read the lock at ${file}`, { cause })
	}
	if (!isRecord(raw)) throw new TrussError(`the lock at ${file} is not a JSON object`)
	if (raw.lockfileVersion !== LOCKFILE_VERSION) {
		throw new TrussError(`unsupported lockfileVersion ${String(raw.lockfileVersion)} in the lock at ${file}`)
	}
	const plugins: Record<string, LockEntry> = {}
	if (raw.plugins !== undefined && !isRecord(raw.plugins)) {
		throw new TrussError(`\`plugins\` in the lock at ${file} is not an object`)
	}
	for (const [plugin, entry] of Object.entries(raw.plugins ?? {})) {
		if (!isLockEntry(entry)) throw new TrussError(`the entry for ${plugin} in the lock at ${file} is malformed`)
		plugins[plugin] = entry
	}
	return { lockfileVersion: LOCKFILE_VERSION, plugins }
}

function isLockEntry(value: unknown): value is LockEntry {
	return (
		isRecord(value) &&
		typeof value.version === 'string' &&
		isRecord(value.route) &&
		typeof value.route.kind === 'string' &&
		typeof value.route.locator === 'string' &&
		typeof value.descriptorHash === 'string' &&
		isRecord(value.workflows) &&
		isRecord(value.controllers)
	)
}

/** The message for a declared plugin that no installed route found and the lock does not hold. */
export function unresolvedMessage(notInstalled: string): string {
	return `${notInstalled}, and it is not in ${LOCK_PATH}`
}

/**
 * Rewrites the lock from the declaration and what is installed. A declared plugin not
 * installed here keeps its locked entry. Nothing is written when any plugin has a problem.
 */
export function syncLock(cwd: string): SyncResult {
	const file = findDeclaration(cwd)
	if (!file) throw new TrussError(`no declaration at ${DECLARATION_PATH}: run truss init to write one`)
	const declared = readDeclaredPlugins(file)
	const previous = readLock(declared.root)?.plugins ?? {}

	const next: Record<string, LockEntry> = {}
	const changes: SyncResult['changes'] = []
	const problems: DescriptorProblem[] = []

	for (const plugin of declared.plugins) {
		const locked = previous[plugin]
		const installed = resolveInstalled(declared, plugin)
		if (typeof installed === 'string') {
			if (locked) {
				next[plugin] = locked
				changes.push({ plugin, change: 'kept' })
			} else problems.push({ plugin, message: unresolvedMessage(installed) })
			continue
		}
		const read = readInstalledDescriptors(plugin, installed.dir)
		problems.push(...read.problems)
		const entry: LockEntry = {
			version: installed.version,
			route: installed.route,
			descriptorHash: hashDescriptorFiles(installed.dir),
			...read.raw,
		}
		next[plugin] = entry
		changes.push({
			plugin,
			change: !locked ? 'added' : isDeepStrictEqual(locked, entry) ? 'unchanged' : 'updated',
		})
	}
	for (const plugin of Object.keys(previous)) {
		if (!declared.plugins.includes(plugin)) changes.push({ plugin, change: 'removed' })
	}
	changes.sort((a, b) => a.plugin.localeCompare(b.plugin))

	if (problems.length > 0) return { changes, problems: sortProblems(problems), locked: 0 }
	writeLock(declared, next)
	return { changes, problems, locked: Object.keys(next).length }
}

function writeLock(declared: DeclaredPlugins, plugins: Record<string, LockEntry>) {
	const sorted: Record<string, LockEntry> = {}
	for (const plugin of Object.keys(plugins).sort()) sorted[plugin] = plugins[plugin] as LockEntry
	const lock: Lock = { lockfileVersion: LOCKFILE_VERSION, plugins: sorted }
	const file = join(declared.root, LOCK_PATH)
	mkdirSync(dirname(file), { recursive: true })
	writeFileSync(file, `${JSON.stringify(lock, null, '\t')}\n`)
}
