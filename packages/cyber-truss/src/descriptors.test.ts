import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrussError } from './cli-error.js'
import { listDescriptors } from './descriptors.js'
import { setOutputFormat } from './output.js'
import { createProgram } from './program.js'

let root: string

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'truss-descriptors-'))
})

afterEach(() => {
	rmSync(root, { recursive: true, force: true })
	setOutputFormat('text')
	vi.restoreAllMocks()
})

function write(path: string, content: unknown) {
	const file = join(root, path)
	mkdirSync(dirname(file), { recursive: true })
	writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content))
}

function declare(declaration: Record<string, unknown>) {
	write('.agents/truss/declaration.json', { schemaVersion: 1, ...declaration })
}

/** A stub plugin installed the way npm installs it: at node_modules/<package>. */
function installPlugin(pkg: string, files: Record<string, unknown>) {
	write(`node_modules/${pkg}/package.json`, { name: pkg, version: '1.0.0' })
	for (const [path, content] of Object.entries(files)) write(`node_modules/${pkg}/${path}`, content)
}

const implementWorkflow = {
	schemaVersion: 1,
	reads: ['spec'],
	owns: ['code'],
	outputs: [],
	skill: 'implement-workflow',
}
const specController = { schemaVersion: 1, holds: 'spec', skill: 'spec-controller' }

describe(listDescriptors.name, () => {
	it('reports no declaration when .agents/truss/declaration.json is absent', () => {
		expect(listDescriptors(root)).toEqual({ declaration: undefined, descriptors: [], problems: [] })
	})

	it('lists every descriptor a declared plugin ships, not only the allowlisted ones', () => {
		declare({
			plugins: { sdd: { npm: 'cyber-sdd-2' } },
			artifactSets: { spec: { axis: 'unit-of-change', members: [], controller: 'sdd:spec-controller' } },
		})
		installPlugin('cyber-sdd-2', {
			'truss/workflows/implement-workflow.json': implementWorkflow,
			'truss/controllers/spec-controller.json': specController,
		})

		const result = listDescriptors(root)

		expect(result.problems).toEqual([])
		expect(result.descriptors).toEqual([
			{
				id: 'sdd:implement-workflow',
				kind: 'workflow',
				plugin: 'sdd',
				reads: ['spec'],
				owns: ['code'],
				outputs: [],
				skill: 'implement-workflow',
			},
			{ id: 'sdd:spec-controller', kind: 'controller', plugin: 'sdd', holds: 'spec', skill: 'spec-controller' },
		])
	})

	it('takes plugin ids from workflow entries, bare or with bind', () => {
		declare({ workflows: ['a:one', { id: 'b:two', bind: { corpus: 'golden' } }] })
		installPlugin('a', { 'truss/workflows/one.json': implementWorkflow })
		installPlugin('b', { 'truss/workflows/two.json': implementWorkflow })

		expect(listDescriptors(root).descriptors.map((d) => d.id)).toEqual(['a:one', 'b:two'])
	})

	it('takes the npm package name to be the plugin name when the plugins map has no entry', () => {
		declare({ workflows: ['sdd:implement-workflow'] })
		installPlugin('sdd', { 'truss/workflows/implement-workflow.json': implementWorkflow })

		expect(listDescriptors(root).descriptors.map((d) => d.id)).toEqual(['sdd:implement-workflow'])
	})

	it('does not resolve local controllers', () => {
		declare({
			artifactSets: { ts: { axis: 'governance-target', members: [], controller: 'local:tsc' } },
			controllers: { tsc: { command: 'pnpm typecheck' } },
		})

		expect(listDescriptors(root)).toMatchObject({ descriptors: [], problems: [] })
	})

	it('resolves a package installed in a parent folder, as Node resolution does', () => {
		installPlugin('sdd', { 'truss/workflows/implement-workflow.json': implementWorkflow })
		const nested = join(root, 'packages', 'app')
		mkdirSync(join(nested, '.agents/truss'), { recursive: true })
		writeFileSync(
			join(nested, '.agents/truss/declaration.json'),
			JSON.stringify({ workflows: ['sdd:implement-workflow'] }),
		)

		expect(listDescriptors(nested).descriptors.map((d) => d.id)).toEqual(['sdd:implement-workflow'])
	})

	it('reports a plugin that does not resolve, and still lists the others', () => {
		declare({ plugins: { gone: { npm: 'not-installed' } }, workflows: ['gone:x', 'sdd:implement-workflow'] })
		installPlugin('sdd', { 'truss/workflows/implement-workflow.json': implementWorkflow })

		const result = listDescriptors(root)

		expect(result.descriptors.map((d) => d.id)).toEqual(['sdd:implement-workflow'])
		expect(result.problems).toEqual([
			{ plugin: 'gone', message: 'package not-installed is not installed (no node_modules/not-installed found)' },
		])
	})

	it('reports a malformed descriptor by plugin and path, and still lists the others', () => {
		declare({ workflows: ['sdd:implement-workflow'] })
		installPlugin('sdd', {
			'truss/workflows/implement-workflow.json': implementWorkflow,
			'truss/workflows/broken.json': '{ not json',
			'truss/controllers/no-holds.json': { skill: 'x' },
			'truss/workflows/bad-roles.json': { reads: 'spec' },
		})

		const result = listDescriptors(root)

		expect(result.descriptors.map((d) => d.id)).toEqual(['sdd:implement-workflow'])
		expect(result.problems).toEqual([
			{ plugin: 'sdd', path: 'truss/controllers/no-holds.json', message: '`holds` must be a set name' },
			{ plugin: 'sdd', path: 'truss/workflows/bad-roles.json', message: '`reads` must be a list of set names' },
			{ plugin: 'sdd', path: 'truss/workflows/broken.json', message: 'not valid JSON' },
		])
	})

	it('reports a descriptor with an unknown schemaVersion', () => {
		declare({ workflows: ['sdd:w'] })
		installPlugin('sdd', { 'truss/workflows/w.json': { ...implementWorkflow, schemaVersion: 2 } })

		expect(listDescriptors(root).problems).toEqual([
			{ plugin: 'sdd', path: 'truss/workflows/w.json', message: 'unsupported schemaVersion 2' },
		])
	})

	it('ignores files that are not JSON in a descriptor folder', () => {
		declare({ workflows: ['sdd:w'] })
		installPlugin('sdd', { 'truss/workflows/w.json': implementWorkflow, 'truss/workflows/README.md': '# notes' })

		expect(listDescriptors(root)).toMatchObject({ problems: [], descriptors: [{ id: 'sdd:w' }] })
	})

	it('fails on a declaration that is not valid JSON, naming the file', () => {
		write('.agents/truss/declaration.json', '{ nope')

		expect(() => listDescriptors(root)).toThrow(TrussError)
		expect(() => listDescriptors(root)).toThrow(/\.agents\/truss\/declaration\.json/)
	})
})

describe('truss descriptors', () => {
	function run(...args: string[]) {
		vi.spyOn(process, 'cwd').mockReturnValue(root)
		const log = vi.spyOn(console, 'log').mockImplementation(() => {})
		const result = createProgram('1.2.3').parseAsync(['node', 'truss', ...args])
		return { result, log }
	}

	it('prints the descriptors as JSON under --json', async () => {
		declare({ workflows: ['sdd:implement-workflow'] })
		installPlugin('sdd', {
			'truss/workflows/implement-workflow.json': implementWorkflow,
			'truss/controllers/spec-controller.json': specController,
		})

		const { result, log } = run('--json', 'descriptors')
		await result

		expect(JSON.parse(log.mock.calls[0]?.[0])).toEqual({
			count: 2,
			entity: 'descriptors',
			items: [
				{
					id: 'sdd:implement-workflow',
					kind: 'workflow',
					plugin: 'sdd',
					reads: ['spec'],
					owns: ['code'],
					outputs: [],
					skill: 'implement-workflow',
				},
				{ id: 'sdd:spec-controller', kind: 'controller', plugin: 'sdd', holds: 'spec', skill: 'spec-controller' },
			],
			problems: [],
		})
	})

	it('prints one line per descriptor in text mode', async () => {
		declare({ workflows: ['sdd:implement-workflow'] })
		installPlugin('sdd', {
			'truss/workflows/implement-workflow.json': implementWorkflow,
			'truss/controllers/spec-controller.json': specController,
		})

		const { result, log } = run('descriptors')
		await result

		expect(log.mock.calls[0]?.[0]).toBe(
			[
				'2 descriptors found',
				'sdd:implement-workflow  workflow    reads spec; owns code',
				'sdd:spec-controller     controller  holds spec',
			].join('\n'),
		)
	})

	it('says 0 descriptors found, with a hint, when there is no declaration', async () => {
		const { result, log } = run('--json', 'descriptors')
		await result

		expect(JSON.parse(log.mock.calls[0]?.[0])).toEqual({
			count: 0,
			entity: 'descriptors',
			items: [],
			hint: 'no declaration at .agents/truss/declaration.json: declare the workflows and controllers the repository runs there',
		})
	})

	it('names the empty state in text mode', async () => {
		const { result, log } = run('descriptors')
		await result

		expect(log.mock.calls[0]?.[0]).toMatch(/^0 descriptors found\n.*\.agents\/truss\/declaration\.json/)
	})

	it('lists what it can, then fails with the problems counted', async () => {
		declare({ workflows: ['gone:x', 'sdd:implement-workflow'] })
		installPlugin('sdd', {
			'truss/workflows/implement-workflow.json': implementWorkflow,
			'truss/workflows/broken.json': '{',
		})

		const { result, log } = run('--json', 'descriptors')
		const error = await result.catch((e: unknown) => e)

		expect(error).toBeInstanceOf(TrussError)
		expect((error as TrussError).exitCode).toBe(1)
		expect((error as TrussError).message).toBe('2 descriptor problems found')
		const printed = JSON.parse(log.mock.calls[0]?.[0])
		expect(printed.items.map((d: { id: string }) => d.id)).toEqual(['sdd:implement-workflow'])
		expect(printed.problems).toHaveLength(2)
	})
})
