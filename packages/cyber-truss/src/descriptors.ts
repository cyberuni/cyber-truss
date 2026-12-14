import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { TrussError } from './cli-error.js'
import { isRepositoryRoot } from './repository.js'

/**
 * Lists the Workflow and Controller descriptors the declaration's plugins supply.
 *
 * Shapes and locations follow the declaration page
 * (https://cyberuni.github.io/cyber-truss/model/declaration/). The plugins come from the
 * ids the declaration names, never from a scan, and each descriptor is read as data:
 * plugin code is never imported. Only the npm route resolves a plugin here; harness
 * install records and the lock file are a later route.
 */

export const DECLARATION_PATH = '.agents/truss/declaration.json'

interface WorkflowDescriptor {
	id: string
	kind: 'workflow'
	plugin: string
	reads: string[]
	owns: string[]
	outputs: string[]
	skill?: string
	command?: string
}

interface ControllerDescriptor {
	id: string
	kind: 'controller'
	plugin: string
	holds: string
	skill?: string
	command?: string
}

export type Descriptor = WorkflowDescriptor | ControllerDescriptor

/** Something that kept a plugin or a descriptor out of the list. `path` is relative to the plugin root. */
export interface DescriptorProblem {
	plugin: string
	path?: string
	message: string
}

/** The part of the declaration this listing reads. Validating the rest is `truss init`'s job. */
interface DeclarationSummary {
	path: string
	plugins: string[]
}

interface DescriptorListing {
	declaration: DeclarationSummary | undefined
	descriptors: Descriptor[]
	problems: DescriptorProblem[]
}

const SCHEMA_VERSION = 1
const LOCAL = 'local'
const KINDS = [
	['workflows', 'workflow'],
	['controllers', 'controller'],
] as const

export function listDescriptors(cwd: string): DescriptorListing {
	const declarationFile = findDeclaration(cwd)
	if (!declarationFile) return { declaration: undefined, descriptors: [], problems: [] }

	const declaration = readDeclaration(declarationFile)
	const descriptors: Descriptor[] = []
	const problems: DescriptorProblem[] = []

	for (const plugin of declaration.plugins) {
		const pkg = declaration.packages[plugin] ?? plugin
		const pluginRoot = resolvePackage(declarationRoot(declarationFile), pkg)
		if (!pluginRoot) {
			problems.push({ plugin, message: `package ${pkg} is not installed (no node_modules/${pkg} found)` })
			continue
		}
		readPlugin(plugin, pluginRoot, descriptors, problems)
	}

	descriptors.sort((a, b) => a.id.localeCompare(b.id))
	problems.sort((a, b) => a.plugin.localeCompare(b.plugin) || (a.path ?? '').localeCompare(b.path ?? ''))
	return {
		declaration: { path: declarationFile, plugins: declaration.plugins },
		descriptors,
		problems,
	}
}

/** The folder that holds `.agents/`, which is where Node resolution starts. */
function declarationRoot(declarationFile: string): string {
	let dir = declarationFile
	for (let i = DECLARATION_PATH.split('/').length; i > 0; i--) dir = dirname(dir)
	return dir
}

/**
 * The nearest declaration at or above `cwd`, so a command works from a subfolder. The
 * walk stops at the repository root: a declaration above it belongs to no repository here.
 */
export function findDeclaration(cwd: string): string | undefined {
	for (let dir = cwd; ; dir = dirname(dir)) {
		const file = join(dir, DECLARATION_PATH)
		if (existsSync(file)) return file
		if (isRepositoryRoot(dir) || dirname(dir) === dir) return undefined
	}
}

function readDeclaration(file: string): { plugins: string[]; packages: Record<string, string> } {
	let raw: unknown
	try {
		raw = JSON.parse(readFileSync(file, 'utf8'))
	} catch (cause) {
		throw new TrussError(`cannot read the declaration at ${file}`, { cause })
	}
	if (!isRecord(raw)) throw new TrussError(`the declaration at ${file} is not a JSON object`)

	const ids: unknown[] = []
	if (isRecord(raw.artifactSets)) {
		for (const set of Object.values(raw.artifactSets)) if (isRecord(set)) ids.push(set.controller)
	}
	if (Array.isArray(raw.workflows)) {
		for (const entry of raw.workflows) ids.push(isRecord(entry) ? entry.id : entry)
	}

	const plugins = new Set<string>()
	for (const id of ids) {
		if (typeof id !== 'string') continue
		const separator = id.indexOf(':')
		const plugin = separator > 0 ? id.slice(0, separator) : undefined
		if (plugin && plugin !== LOCAL) plugins.add(plugin)
	}

	const packages: Record<string, string> = {}
	if (isRecord(raw.plugins)) {
		for (const [plugin, entry] of Object.entries(raw.plugins)) {
			if (isRecord(entry) && typeof entry.npm === 'string') packages[plugin] = entry.npm
		}
	}

	return { plugins: [...plugins].sort(), packages }
}

/**
 * Node's lookup for a bare package: `node_modules/<pkg>` in the starting folder and each
 * parent. Done by hand rather than with `require.resolve`, because a package's `exports`
 * may hide its `package.json`, and only the folder is needed.
 */
function resolvePackage(from: string, pkg: string): string | undefined {
	for (let dir = from; ; dir = dirname(dir)) {
		const candidate = join(dir, 'node_modules', pkg)
		if (existsSync(join(candidate, 'package.json'))) return candidate
		if (dirname(dir) === dir) return undefined
	}
}

function readPlugin(plugin: string, root: string, descriptors: Descriptor[], problems: DescriptorProblem[]) {
	for (const [folder, kind] of KINDS) {
		const dir = join(root, 'truss', folder)
		if (!existsSync(dir)) continue
		const files = readdirSync(dir)
			.filter((f) => f.endsWith('.json'))
			.sort()
		for (const file of files) {
			const path = `truss/${folder}/${file}`
			const result = parseDescriptor(kind, plugin, file.slice(0, -'.json'.length), join(dir, file))
			if (typeof result === 'string') problems.push({ plugin, path, message: result })
			else descriptors.push(result)
		}
	}
}

/** The descriptor, or a message saying why it is malformed. */
function parseDescriptor(
	kind: 'workflow' | 'controller',
	plugin: string,
	name: string,
	file: string,
): Descriptor | string {
	let raw: unknown
	try {
		raw = JSON.parse(readFileSync(file, 'utf8'))
	} catch {
		return 'not valid JSON'
	}
	if (!isRecord(raw)) return 'not a JSON object'
	if (raw.schemaVersion !== undefined && raw.schemaVersion !== SCHEMA_VERSION) {
		return `unsupported schemaVersion ${String(raw.schemaVersion)}`
	}

	const runner: { skill?: string; command?: string } = {}
	for (const field of ['skill', 'command'] as const) {
		const value = raw[field]
		if (value === undefined) continue
		if (typeof value !== 'string') return `\`${field}\` must be a string`
		runner[field] = value
	}

	const id = `${plugin}:${name}`
	if (kind === 'controller') {
		if (typeof raw.holds !== 'string' || raw.holds === '') return '`holds` must be a set name'
		return { id, kind, plugin, holds: raw.holds, ...runner }
	}

	const roles: Record<'reads' | 'owns' | 'outputs', string[]> = { reads: [], owns: [], outputs: [] }
	for (const role of ['reads', 'owns', 'outputs'] as const) {
		const value = raw[role]
		if (value === undefined) continue
		if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
			return `\`${role}\` must be a list of set names`
		}
		roles[role] = value
	}
	return { id, kind, plugin, ...roles, ...runner }
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}
