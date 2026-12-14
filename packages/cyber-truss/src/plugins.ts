import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { TrussError } from './cli-error.js'
import { isRepositoryRoot } from './repository.js'

/**
 * Finding the plugins a declaration names, and reading their descriptors as data.
 *
 * Shapes and locations follow the declaration page
 * (https://cyberuni.github.io/cyber-truss/model/declaration/). The plugins come from the
 * ids the declaration names, never from a scan, and plugin code is never imported.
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

/** Something that kept a plugin or a descriptor out of the list. `path` names where it was read. */
export interface DescriptorProblem {
	plugin: string
	path?: string
	message: string
}

/** The part of the declaration that says which plugins to resolve. Validating the rest is `truss validate`'s job. */
export interface DeclaredPlugins {
	file: string
	/** The folder that holds `.agents/`: Node resolution and the lock file start here. */
	root: string
	plugins: string[]
	packages: Record<string, string>
}

export interface Route {
	kind: 'npm' | 'claude-code'
	locator: string
}

/** A plugin found installed on this machine. */
export interface InstalledPlugin {
	dir: string
	version: string
	route: Route
}

/** The raw descriptor files of one plugin, keyed by folder and then by name. */
export interface RawDescriptors {
	workflows: Record<string, unknown>
	controllers: Record<string, unknown>
}

const SCHEMA_VERSION = 1
const LOCAL = 'local'
export const KINDS = [
	['workflows', 'workflow'],
	['controllers', 'controller'],
] as const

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

export function readDeclaredPlugins(file: string): DeclaredPlugins {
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

	let root = file
	for (let i = DECLARATION_PATH.split('/').length; i > 0; i--) root = dirname(root)
	return { file, root, plugins: [...plugins].sort(), packages }
}

/**
 * Where the plugin is installed on this machine, or why no route found it. Routes are
 * tried in order: npm, whose record lives in the repository, then Claude Code's install
 * record. Codex and Copilot CLI have no route: Codex's record gives no install path, and
 * Copilot CLI's could not be verified (see #123). A harness's plugin cache is never scanned.
 */
export function resolveInstalled(declared: DeclaredPlugins, plugin: string): InstalledPlugin | string {
	const pkg = declared.packages[plugin] ?? plugin
	const dir = resolvePackage(declared.root, pkg)
	if (dir) return { dir, version: readVersion(join(dir, 'package.json')), route: { kind: 'npm', locator: pkg } }
	const claude = resolveClaudeCode(plugin)
	if (typeof claude !== 'string') return claude
	return `package ${pkg} is not installed (no node_modules/${pkg} found), ${claude}`
}

/**
 * Claude Code keeps `plugins/installed_plugins.json` in its config folder: `plugins` maps
 * `<name>@<marketplace>` to install records, each with `scope`, `installPath`, and
 * `version`. Only user-scope records are read; the project and local scope shapes are
 * unverified.
 */
function resolveClaudeCode(plugin: string): InstalledPlugin | string {
	const configDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
	const notFound = `Claude Code records no user install of ${plugin}`
	let raw: unknown
	try {
		raw = JSON.parse(readFileSync(join(configDir, 'plugins', 'installed_plugins.json'), 'utf8'))
	} catch {
		return notFound
	}
	if (!isRecord(raw) || !isRecord(raw.plugins)) return notFound

	const found: InstalledPlugin[] = []
	for (const [key, records] of Object.entries(raw.plugins)) {
		if (key.slice(0, key.lastIndexOf('@')) !== plugin || !Array.isArray(records)) continue
		const record = records.find(
			(r) => isRecord(r) && r.scope === 'user' && typeof r.installPath === 'string' && existsSync(r.installPath),
		)
		if (!record) continue
		const version = typeof record.version === 'string' ? record.version : 'unknown'
		found.push({ dir: record.installPath, version, route: { kind: 'claude-code', locator: key } })
	}
	if (found.length === 1) return found[0] as InstalledPlugin
	if (found.length === 0) return notFound
	const keys = found.map((f) => f.route.locator).sort()
	return `Claude Code has user installs of ${plugin} from several marketplaces (${keys.join(', ')})`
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

function readVersion(file: string): string {
	try {
		const raw: unknown = JSON.parse(readFileSync(file, 'utf8'))
		if (isRecord(raw) && typeof raw.version === 'string') return raw.version
	} catch {
		// An unreadable manifest leaves the version unknown; the descriptors still resolve.
	}
	return 'unknown'
}

/** Reads every descriptor file under the plugin's `truss/` folder, raw and parsed. */
export function readInstalledDescriptors(plugin: string, dir: string) {
	const raw: RawDescriptors = { workflows: {}, controllers: {} }
	const descriptors: Descriptor[] = []
	const problems: DescriptorProblem[] = []
	for (const [folder, kind] of KINDS) {
		const folderPath = join(dir, 'truss', folder)
		if (!existsSync(folderPath)) continue
		const files = readdirSync(folderPath)
			.filter((f) => f.endsWith('.json'))
			.sort()
		for (const file of files) {
			const path = `truss/${folder}/${file}`
			const name = file.slice(0, -'.json'.length)
			let value: unknown
			try {
				value = JSON.parse(readFileSync(join(folderPath, file), 'utf8'))
			} catch {
				problems.push({ plugin, path, message: 'not valid JSON' })
				continue
			}
			raw[folder][name] = value
			const result = parseDescriptor(kind, plugin, name, value)
			if (typeof result === 'string') problems.push({ plugin, path, message: result })
			else descriptors.push(result)
		}
	}
	return { raw, descriptors, problems }
}

/** The descriptor, or a message saying why it is malformed. */
export function parseDescriptor(
	kind: 'workflow' | 'controller',
	plugin: string,
	name: string,
	raw: unknown,
): Descriptor | string {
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

export function sortProblems(problems: DescriptorProblem[]): DescriptorProblem[] {
	return problems.sort((a, b) => a.plugin.localeCompare(b.plugin) || (a.path ?? '').localeCompare(b.path ?? ''))
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}
