import { readFileSync } from 'node:fs'
import { listDescriptors } from './descriptors.js'
import { type Descriptor, type DescriptorProblem, findDeclaration } from './plugins.js'

/**
 * Validates the repository's declaration against the rules of the declaration page
 * (https://cyberuni.github.io/cyber-truss/model/declaration/) and against the descriptors
 * its plugins supply. Every command that reads the declaration runs this first.
 *
 * A set whose members match nothing is valid: declaring a set is an act of intent, and
 * the set may be filled by a later change.
 */

/** One thing wrong with the declaration. `at` is the dotted path of the offending value. */
export interface DeclarationProblem {
	at: string
	message: string
}

interface DeclarationValidation {
	path: string
	problems: DeclarationProblem[]
	counts: { artifactSets: number; workflows: number; connections: number }
}

/** The keys each object of the declaration may carry. The published JSON Schema defines the same ones. */
export const DECLARATION_KEYS = {
	root: [
		'$schema',
		'schemaVersion',
		'description',
		'plugins',
		'artifactSets',
		'controllers',
		'workflows',
		'connections',
	],
	artifactSet: ['axis', 'members', 'controller', 'pin', 'description'],
	localController: ['skill', 'command', 'description'],
	plugin: ['npm', 'description'],
	workflowEntry: ['id', 'bind', 'description'],
	connection: ['between', 'holds', 'description'],
} as const

const AXES = ['unit-of-change', 'governance-target']
const LOCAL = 'local'
const ID = /^([^:\s]+):([^:\s]+)$/
const HASH_PIN = /^sha256:[0-9a-f]{64}$/

export function validateDeclaration(cwd: string): DeclarationValidation | undefined {
	const path = findDeclaration(cwd)
	if (!path) return undefined

	const text = readFileSync(path, 'utf8')
	let raw: unknown
	try {
		raw = JSON.parse(text)
	} catch (cause) {
		return {
			path,
			problems: [{ at: '', message: `not valid JSON: ${(cause as Error).message}` }],
			counts: { artifactSets: 0, workflows: 0, connections: 0 },
		}
	}

	const { descriptors, problems: descriptorProblems } = listDescriptors(cwd)
	const checker = new Checker(descriptors, descriptorProblems)
	for (const { at, key } of findDuplicateKeys(text)) checker.add(at, `duplicate key "${key}"`)
	checker.declaration(raw)
	checker.pluginProblems()

	return {
		path,
		problems: checker.problems,
		counts: {
			artifactSets: isRecord(raw) && isRecord(raw.artifactSets) ? Object.keys(raw.artifactSets).length : 0,
			workflows: isRecord(raw) && Array.isArray(raw.workflows) ? raw.workflows.length : 0,
			connections: isRecord(raw) && Array.isArray(raw.connections) ? raw.connections.length : 0,
		},
	}
}

class Checker {
	readonly problems: DeclarationProblem[] = []
	private sets = new Set<string>()
	private localControllers = new Set<string>()
	/** Plugin-level problems already carried by an unknown-id message, so each is reported once. */
	private reported = new Set<DescriptorProblem>()

	constructor(
		private readonly descriptors: Descriptor[],
		private readonly descriptorProblems: DescriptorProblem[],
	) {}

	add(at: string, message: string) {
		this.problems.push({ at, message })
	}

	/**
	 * Plugin-level problems no unknown id carried: an installed plugin the lock does not
	 * record, or a locked plugin the declaration no longer names. The descriptors still
	 * resolve, so nothing else would report them.
	 */
	pluginProblems() {
		for (const p of this.descriptorProblems) {
			if (p.path === undefined && !this.reported.has(p)) this.add('', `plugin ${p.plugin}: ${p.message}`)
		}
	}

	declaration(raw: unknown) {
		if (!isRecord(raw)) return this.add('', 'the declaration must be a JSON object')
		this.keys('', raw, DECLARATION_KEYS.root)
		if (raw.schemaVersion !== 1) this.add('schemaVersion', 'schemaVersion must be 1')
		if (raw.$schema !== undefined && typeof raw.$schema !== 'string') this.add('$schema', '$schema must be a URL')
		this.description('', raw)

		// Names first, so a reference can be checked wherever it appears.
		if (isRecord(raw.artifactSets)) for (const name of Object.keys(raw.artifactSets)) this.sets.add(name)
		if (isRecord(raw.controllers)) for (const name of Object.keys(raw.controllers)) this.localControllers.add(name)

		this.record('plugins', raw.plugins, (at, entry, name) => this.plugin(at, entry, name))
		this.record('artifactSets', raw.artifactSets, (at, entry) => this.artifactSet(at, entry))
		this.record('controllers', raw.controllers, (at, entry) => this.localController(at, entry))
		this.list('workflows', raw.workflows, (at, entry, seen) => this.workflow(at, entry, seen))
		this.list('connections', raw.connections, (at, entry) => this.connection(at, entry))
	}

	private plugin(at: string, entry: Record<string, unknown>, name: string) {
		this.keys(at, entry, DECLARATION_KEYS.plugin)
		this.description(at, entry)
		if (name === LOCAL) this.add(at, `"${LOCAL}" is reserved for local controllers and is never a plugin name`)
		if (typeof entry.npm !== 'string' || entry.npm === '') this.add(`${at}.npm`, 'npm must be a package name')
	}

	private artifactSet(at: string, entry: Record<string, unknown>) {
		this.keys(at, entry, DECLARATION_KEYS.artifactSet)
		this.description(at, entry)
		if (typeof entry.axis !== 'string' || !AXES.includes(entry.axis)) {
			this.add(`${at}.axis`, `unknown axis ${JSON.stringify(entry.axis)}: use ${AXES.join(' or ')}`)
		}
		if (!isStringList(entry.members)) this.add(`${at}.members`, 'members must be a list of globs')
		this.controllerRef(`${at}.controller`, entry.controller)
		if (entry.pin !== undefined && !isPin(entry.pin)) {
			this.add(`${at}.pin`, 'pin must be { "hash": "sha256:<64 hex digits>" } or { "version": "<string>" }')
		}
	}

	private controllerRef(at: string, id: unknown) {
		const match = typeof id === 'string' ? ID.exec(id) : null
		if (!match) return this.add(at, 'controller must be an id, <plugin>:<name> or local:<name>')
		const [, plugin, name] = match as unknown as [string, string, string]
		if (plugin === LOCAL) {
			if (!this.localControllers.has(name)) {
				this.add(at, `unknown controller "${id}": controllers has no entry "${name}"`)
			}
			return
		}
		this.resolve(at, 'controller', id as string, plugin, name)
	}

	private localController(at: string, entry: Record<string, unknown>) {
		this.keys(at, entry, DECLARATION_KEYS.localController, ['holds'])
		this.description(at, entry)
		if ('holds' in entry) {
			this.add(`${at}.holds`, 'a local controller has no holds: the set that names it records the pairing')
		}
		for (const field of ['skill', 'command'] as const) {
			if (entry[field] !== undefined && typeof entry[field] !== 'string') {
				this.add(`${at}.${field}`, `${field} must be a string`)
			}
		}
		if (entry.skill === undefined && entry.command === undefined) {
			this.add(at, 'a local controller needs skill or command')
		}
	}

	private workflow(at: string, entry: unknown, seen: Set<string>) {
		const object = isRecord(entry) ? entry : undefined
		if (object) {
			this.keys(at, object, DECLARATION_KEYS.workflowEntry)
			this.description(at, object)
		}
		const id = object ? object.id : entry
		const match = typeof id === 'string' ? ID.exec(id) : null
		if (!match) {
			return this.add(object ? `${at}.id` : at, 'a workflow is an id, <plugin>:<name>, or { "id", "bind" }')
		}
		const [, plugin, name] = match as unknown as [string, string, string]
		if (seen.has(id as string)) return this.add(at, `workflow "${id}" is listed more than once`)
		seen.add(id as string)
		if (plugin === LOCAL) return this.add(at, `"${id}": a workflow comes from a plugin, never from "${LOCAL}"`)

		const descriptor = this.resolve(at, 'workflow', id as string, plugin, name)
		const bind = object?.bind
		if (bind !== undefined && !isRecord(bind)) return this.add(`${at}.bind`, 'bind must map set names to set names')
		if (descriptor?.kind !== 'workflow') {
			if (bind) for (const [from, to] of Object.entries(bind)) this.bindTarget(`${at}.bind.${from}`, to)
			return
		}

		const roles = { reads: descriptor.reads, owns: descriptor.owns, outputs: descriptor.outputs }
		const named = new Set(Object.values(roles).flat())
		for (const [from, to] of Object.entries(bind ?? {})) {
			if (!named.has(from)) {
				this.add(`${at}.bind.${from}`, `workflow "${id}" does not read, own, or output a set "${from}"`)
			} else {
				this.bindTarget(`${at}.bind.${from}`, to)
			}
		}
		for (const [role, sets] of Object.entries(roles)) {
			for (const set of sets) {
				if (bind && set in bind) continue
				if (!this.sets.has(set)) {
					this.add(at, `workflow "${id}" ${role} set "${set}", which is neither declared nor bound`)
				}
			}
		}
	}

	private bindTarget(at: string, to: unknown) {
		if (typeof to !== 'string') return this.add(at, 'a bind target must be a set name')
		this.setRef(at, to)
	}

	private connection(at: string, entry: unknown) {
		if (!isRecord(entry)) return this.add(at, 'a connection must be an object')
		this.keys(at, entry, DECLARATION_KEYS.connection)
		this.description(at, entry)
		const between = entry.between
		if (!isStringList(between) || between.length !== 2) {
			this.add(`${at}.between`, 'between must be a pair of set names')
		} else {
			for (const set of between) this.setRef(`${at}.between`, set)
		}
		if (typeof entry.holds !== 'string' || entry.holds === '') {
			this.add(`${at}.holds`, 'holds must say what must hold between the two sets')
		}
	}

	private setRef(at: string, set: string) {
		if (!this.sets.has(set)) this.add(at, `set "${set}" is not declared in artifactSets`)
	}

	/** The descriptor `id` names, or a problem saying why there is none of that kind. */
	private resolve(at: string, kind: Descriptor['kind'], id: string, plugin: string, name: string) {
		const descriptor = this.descriptors.find((d) => d.id === id)
		if (descriptor?.kind === kind) return descriptor
		if (descriptor) {
			this.add(at, `"${id}" is a ${descriptor.kind}, not a ${kind}`)
			return undefined
		}
		const file = `truss/${kind}s/${name}.json`
		const ofPlugin = this.descriptorProblems.filter((p) => p.plugin === plugin)
		const unresolved = ofPlugin.find((p) => p.path === undefined)
		const malformed = ofPlugin.find((p) => p.path === file)
		if (unresolved) this.reported.add(unresolved)
		if (unresolved) this.add(at, `unknown ${kind} "${id}": plugin ${plugin} did not resolve: ${unresolved.message}`)
		else if (malformed)
			this.add(at, `unknown ${kind} "${id}": its descriptor ${file} is malformed: ${malformed.message}`)
		else this.add(at, `unknown ${kind} "${id}": plugin ${plugin} supplies no such ${kind}`)
		return undefined
	}

	private record(
		at: string,
		value: unknown,
		check: (at: string, entry: Record<string, unknown>, name: string) => void,
	) {
		if (value === undefined) return
		if (!isRecord(value)) return this.add(at, `${at} must be an object keyed by name`)
		for (const [name, entry] of Object.entries(value)) {
			if (!isRecord(entry)) this.add(`${at}.${name}`, `${at}.${name} must be an object`)
			else check(`${at}.${name}`, entry, name)
		}
	}

	private list(at: string, value: unknown, check: (at: string, entry: unknown, seen: Set<string>) => void) {
		if (value === undefined) return
		if (!Array.isArray(value)) return this.add(at, `${at} must be a list`)
		const seen = new Set<string>()
		value.forEach((entry, index) => {
			check(`${at}[${index}]`, entry, seen)
		})
	}

	private keys(at: string, entry: Record<string, unknown>, allowed: readonly string[], reported: string[] = []) {
		for (const key of Object.keys(entry)) {
			if (!allowed.includes(key) && !reported.includes(key)) this.add(join(at, key), `unknown key "${key}"`)
		}
	}

	private description(at: string, entry: Record<string, unknown>) {
		if (entry.description !== undefined && typeof entry.description !== 'string') {
			this.add(join(at, 'description'), 'description must be a string')
		}
	}
}

function join(at: string, key: string) {
	return at === '' ? key : `${at}.${key}`
}

/**
 * Keys an object repeats. `JSON.parse` keeps the last of them silently, so a set declared
 * twice would lose one copy unseen. Walks text that `JSON.parse` has already accepted.
 */
function findDuplicateKeys(text: string): { at: string; key: string }[] {
	const found: { at: string; key: string }[] = []
	let i = 0
	const space = () => {
		while (i < text.length && ' \t\n\r'.includes(text.charAt(i))) i++
	}
	const string = () => {
		const start = i++
		while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1
		i++
		return JSON.parse(text.slice(start, i)) as string
	}
	const value = (at: string): void => {
		space()
		const c = text[i]
		if (c === '{') {
			i++
			space()
			if (text[i] === '}') {
				i++
				return
			}
			const seen = new Set<string>()
			for (;;) {
				space()
				const key = string()
				if (seen.has(key)) found.push({ at, key })
				seen.add(key)
				space()
				i++ // the colon
				value(join(at, key))
				space()
				if (text[i++] === '}') return
			}
		} else if (c === '[') {
			i++
			space()
			if (text[i] === ']') {
				i++
				return
			}
			for (let index = 0; ; index++) {
				value(`${at}[${index}]`)
				space()
				if (text[i++] === ']') return
			}
		} else if (c === '"') {
			string()
		} else {
			while (i < text.length && !',]} \t\n\r'.includes(text.charAt(i))) i++
		}
	}
	value('')
	return found
}

function isPin(value: unknown): boolean {
	if (!isRecord(value)) return false
	const keys = Object.keys(value)
	if (keys.length !== 1) return false
	if (keys[0] === 'hash') return typeof value.hash === 'string' && HASH_PIN.test(value.hash)
	if (keys[0] === 'version') return typeof value.version === 'string' && value.version !== ''
	return false
}

function isStringList(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((v) => typeof v === 'string')
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}
