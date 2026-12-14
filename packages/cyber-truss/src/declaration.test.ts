import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TrussError } from './cli-error.js'
import { DECLARATION_KEYS, validateDeclaration } from './declaration.js'
import { LOCK_PATH } from './lock.js'
import { createTestRepo, implementWorkflow, specController } from './test-repo.js'

let repo: ReturnType<typeof createTestRepo>

beforeEach(() => {
	repo = createTestRepo('declaration')
})

afterEach(() => repo.cleanup())

const HASH = `sha256:${'ab'.repeat(32)}`

/** The sdd plugin as the declaration page describes it, under its npm name. */
function installSdd() {
	repo.installPlugin('cyber-sdd-2', {
		'truss/workflows/implement-workflow.json': implementWorkflow,
		'truss/controllers/spec-controller.json': specController,
		'truss/controllers/code-controller.json': { schemaVersion: 1, holds: 'code', skill: 'code-controller' },
	})
}

function installEvals() {
	repo.installPlugin('cyber-agentkit', {
		'truss/workflows/eval-workflow.json': { schemaVersion: 1, reads: ['corpus'], owns: [], outputs: [] },
		'truss/controllers/eval-controller.json': { schemaVersion: 1, holds: 'corpus', command: 'eval' },
	})
}

const specSet = { axis: 'unit-of-change', members: ['.agents/spec/**/*.md'], controller: 'sdd:spec-controller' }
const codeSet = { axis: 'unit-of-change', members: ['src/**/*.ts'], controller: 'sdd:code-controller' }
const sdd = { sdd: { npm: 'cyber-sdd-2' } }

function problems() {
	const result = validateDeclaration(repo.root)
	if (!result) throw new Error('expected a declaration')
	return result.problems
}

describe(validateDeclaration.name, () => {
	it('returns undefined when there is no declaration', () => {
		expect(validateDeclaration(repo.root)).toBeUndefined()
	})

	it('accepts an empty declaration', () => {
		repo.declare({ artifactSets: {}, workflows: [], connections: [] })

		expect(validateDeclaration(repo.root)).toEqual({
			path: join(repo.root, '.agents/truss/declaration.json'),
			problems: [],
			counts: { artifactSets: 0, workflows: 0, connections: 0 },
		})
	})

	it('accepts the full example from the declaration page', () => {
		installSdd()
		installEvals()
		repo.declare({
			$schema: 'https://cyberuni.github.io/cyber-truss/schemas/declaration.v1.json',
			description: 'the example',
			plugins: sdd,
			artifactSets: {
				spec: specSet,
				code: codeSet,
				typescript: { axis: 'governance-target', members: ['**/*.ts'], controller: 'local:tsc' },
				'golden-corpus': {
					axis: 'governance-target',
					description: 'Curated eval cases',
					members: ['evals/golden/**/*.jsonl'],
					controller: 'cyber-agentkit:eval-controller',
					pin: { hash: HASH },
				},
			},
			controllers: { tsc: { command: 'pnpm typecheck' } },
			workflows: ['sdd:implement-workflow', { id: 'cyber-agentkit:eval-workflow', bind: { corpus: 'golden-corpus' } }],
			connections: [{ between: ['spec', 'code'], holds: 'every criterion in spec is met by code' }],
		})
		repo.sync()

		expect(problems()).toEqual([])
	})

	it('accepts a set whose members match nothing, since declaring it is intent', () => {
		installSdd()
		repo.declare({ plugins: sdd, artifactSets: { spec: { ...specSet, members: ['nowhere/**/*.md'] } } })
		repo.sync()

		expect(problems()).toEqual([])
	})

	it('reports a declaration that is not valid JSON', () => {
		repo.write('.agents/truss/declaration.json', '{ nope')

		expect(problems()).toEqual([{ at: '', message: expect.stringMatching(/^not valid JSON/) }])
	})

	it('requires schemaVersion 1', () => {
		repo.write('.agents/truss/declaration.json', {})
		expect(problems()).toContainEqual({ at: 'schemaVersion', message: 'schemaVersion must be 1' })

		repo.declare({ schemaVersion: 2 })
		expect(problems()).toContainEqual({ at: 'schemaVersion', message: 'schemaVersion must be 1' })
	})

	it('reports a key the schema does not define, naming it', () => {
		repo.declare({ workflow: ['sdd:implement-workflow'] })

		expect(problems()).toEqual([{ at: 'workflow', message: 'unknown key "workflow"' }])
	})

	it('reports a duplicate set name, which JSON.parse would silently drop', () => {
		installSdd()
		repo.write(
			'.agents/truss/declaration.json',
			`{ "schemaVersion": 1, "plugins": { "sdd": { "npm": "cyber-sdd-2" } }, "artifactSets": {
				"spec": ${JSON.stringify(specSet)},
				"spec": ${JSON.stringify(specSet)}
			} }`,
		)
		repo.sync()

		expect(problems()).toEqual([{ at: 'artifactSets', message: 'duplicate key "spec"' }])
	})

	it('reports an unknown axis, naming it', () => {
		installSdd()
		repo.declare({ plugins: sdd, artifactSets: { spec: { ...specSet, axis: 'sideways' } } })
		repo.sync()

		expect(problems()).toEqual([
			{
				at: 'artifactSets.spec.axis',
				message: 'unknown axis "sideways": use unit-of-change or governance-target',
			},
		])
	})

	it('reports a set with malformed members or pin', () => {
		installSdd()
		repo.declare({
			plugins: sdd,
			artifactSets: { spec: { ...specSet, members: 'src/**', pin: { hash: 'md5:1' } } },
		})
		repo.sync()

		expect(problems()).toEqual([
			{ at: 'artifactSets.spec.members', message: 'members must be a list of globs' },
			{
				at: 'artifactSets.spec.pin',
				message: 'pin must be { "hash": "sha256:<64 hex digits>" } or { "version": "<string>" }',
			},
		])
	})

	it('reports a controller no installed plugin supplies, naming it', () => {
		installSdd()
		repo.declare({ plugins: sdd, artifactSets: { spec: { ...specSet, controller: 'sdd:nope' } } })
		repo.sync()

		expect(problems()).toEqual([
			{
				at: 'artifactSets.spec.controller',
				message: 'unknown controller "sdd:nope": plugin sdd supplies no such controller',
			},
		])
	})

	it('says why a controller is unknown when its plugin does not resolve', () => {
		repo.declare({ plugins: sdd, artifactSets: { spec: specSet } })

		expect(problems()).toEqual([
			{
				at: 'artifactSets.spec.controller',
				message: expect.stringMatching(/^unknown controller "sdd:spec-controller": .*cyber-sdd-2 is not installed/),
			},
		])
	})

	it('reports a workflow named where a controller belongs', () => {
		installSdd()
		repo.declare({ plugins: sdd, artifactSets: { spec: { ...specSet, controller: 'sdd:implement-workflow' } } })
		repo.sync()

		expect(problems()).toEqual([
			{
				at: 'artifactSets.spec.controller',
				message: '"sdd:implement-workflow" is a workflow, not a controller',
			},
		])
	})

	it('resolves a local controller only through the controllers object', () => {
		repo.declare({ artifactSets: { ts: { axis: 'governance-target', members: [], controller: 'local:tsc' } } })

		expect(problems()).toEqual([
			{
				at: 'artifactSets.ts.controller',
				message: 'unknown controller "local:tsc": controllers has no entry "tsc"',
			},
		])
	})

	it('rejects holds on a local controller, since the set records the pairing', () => {
		repo.declare({
			artifactSets: { ts: { axis: 'governance-target', members: [], controller: 'local:tsc' } },
			controllers: { tsc: { command: 'tsc', holds: 'ts' } },
		})

		expect(problems()).toEqual([
			{
				at: 'controllers.tsc.holds',
				message: 'a local controller has no holds: the set that names it records the pairing',
			},
		])
	})

	it('requires a local controller to say how it runs', () => {
		repo.declare({ controllers: { tsc: {} } })

		expect(problems()).toEqual([{ at: 'controllers.tsc', message: 'a local controller needs skill or command' }])
	})

	it('reports an installed plugin the lock does not record', () => {
		installSdd()
		repo.declare({ plugins: sdd, artifactSets: { spec: specSet } })

		expect(problems()).toEqual([{ at: '', message: `plugin sdd: not in ${LOCK_PATH}; run truss sync to record it` }])
	})

	it('reports a locked plugin the declaration no longer names', () => {
		installSdd()
		repo.declare({ plugins: sdd, artifactSets: { spec: specSet } })
		repo.sync()
		repo.declare({})

		expect(problems()).toEqual([
			{
				at: '',
				message: `plugin sdd: in ${LOCK_PATH} but the declaration no longer names it; run truss sync to drop it`,
			},
		])
	})

	it('reports drift once, through the id it leaves unresolved', () => {
		installSdd()
		repo.declare({ plugins: sdd, artifactSets: { spec: specSet } })
		repo.sync()
		repo.installPlugin('cyber-sdd-2', { 'truss/controllers/spec-controller.json': { ...specController, holds: 'x' } })

		expect(problems()).toEqual([
			{
				at: 'artifactSets.spec.controller',
				message: `unknown controller "sdd:spec-controller": plugin sdd did not resolve: installed descriptors differ from ${LOCK_PATH}; run truss sync to record them`,
			},
		])
	})

	it('reports a workflow no installed plugin supplies, naming it', () => {
		installSdd()
		repo.declare({ plugins: sdd, workflows: ['sdd:nope'] })
		repo.sync()

		expect(problems()).toEqual([
			{ at: 'workflows[0]', message: 'unknown workflow "sdd:nope": plugin sdd supplies no such workflow' },
		])
	})

	it('reports a workflow listed twice', () => {
		installSdd()
		repo.declare({
			plugins: sdd,
			artifactSets: { spec: specSet, code: codeSet },
			workflows: ['sdd:implement-workflow', { id: 'sdd:implement-workflow' }],
		})
		repo.sync()

		expect(problems()).toEqual([
			{ at: 'workflows[1]', message: 'workflow "sdd:implement-workflow" is listed more than once' },
		])
	})

	it('reports a set a workflow names that is neither declared nor bound', () => {
		installSdd()
		repo.declare({ plugins: sdd, artifactSets: { spec: specSet }, workflows: ['sdd:implement-workflow'] })
		repo.sync()

		expect(problems()).toEqual([
			{
				at: 'workflows[0]',
				message: 'workflow "sdd:implement-workflow" owns set "code", which is neither declared nor bound',
			},
		])
	})

	it('checks both sides of a bind', () => {
		installEvals()
		repo.declare({
			workflows: [{ id: 'cyber-agentkit:eval-workflow', bind: { corpus: 'golden', extra: 'golden' } }],
		})
		repo.sync()

		expect(problems()).toEqual([
			{
				at: 'workflows[0].bind.corpus',
				message: 'set "golden" is not declared in artifactSets',
			},
			{
				at: 'workflows[0].bind.extra',
				message: 'workflow "cyber-agentkit:eval-workflow" does not read, own, or output a set "extra"',
			},
		])
	})

	it('reports a connection naming an undeclared set, naming the set', () => {
		installSdd()
		repo.declare({
			plugins: sdd,
			artifactSets: { spec: specSet },
			connections: [{ between: ['spec', 'docs'], holds: 'docs describe the spec' }],
		})
		repo.sync()

		expect(problems()).toEqual([
			{ at: 'connections[0].between', message: 'set "docs" is not declared in artifactSets' },
		])
	})

	it('reports a malformed connection', () => {
		repo.declare({ connections: [{ between: ['a'] }] })

		expect(problems()).toEqual([
			{ at: 'connections[0].between', message: 'between must be a pair of set names' },
			{ at: 'connections[0].holds', message: 'holds must say what must hold between the two sets' },
		])
	})

	it('finds the declaration from a subfolder', () => {
		repo.declare({})

		expect(validateDeclaration(join(repo.root, 'packages', 'app'))?.problems).toEqual([])
	})
})

describe('the published schema', () => {
	const schema = JSON.parse(readFileSync(join(import.meta.dirname, '../schemas/declaration.v1.json'), 'utf8'))

	it('defines the keys the validator accepts', () => {
		expect(Object.keys(schema.properties).sort()).toEqual([...DECLARATION_KEYS.root].sort())
		expect(Object.keys(schema.$defs.artifactSet.properties).sort()).toEqual([...DECLARATION_KEYS.artifactSet].sort())
		expect(Object.keys(schema.$defs.localController.properties).sort()).toEqual(
			[...DECLARATION_KEYS.localController].sort(),
		)
		expect(Object.keys(schema.$defs.plugin.properties).sort()).toEqual([...DECLARATION_KEYS.plugin].sort())
		expect(Object.keys(schema.$defs.workflowEntry.properties).sort()).toEqual(
			[...DECLARATION_KEYS.workflowEntry].sort(),
		)
		expect(Object.keys(schema.$defs.connection.properties).sort()).toEqual([...DECLARATION_KEYS.connection].sort())
	})
})

describe('truss validate', () => {
	it('reports a valid declaration with what it declares, under --json', async () => {
		repo.declare({ artifactSets: {}, workflows: [], connections: [] })

		const { result, log } = repo.run(['--json', 'validate'])
		await result

		expect(JSON.parse(log.mock.calls[0]?.[0])).toEqual({
			valid: true,
			path: '.agents/truss/declaration.json',
			counts: { artifactSets: 0, workflows: 0, connections: 0 },
			problems: [],
		})
	})

	it('names the counts in text mode, so an empty declaration reads as empty', async () => {
		repo.declare({})

		const { result, log } = repo.run(['validate'])
		await result

		expect(log.mock.calls[0]?.[0]).toBe(
			'.agents/truss/declaration.json is valid: 0 artifact sets, 0 workflows, 0 connections',
		)
	})

	it('lists the problems, then fails with them counted', async () => {
		repo.declare({ workflow: [], connections: [{ between: ['a', 'b'], holds: 'x' }] })

		const { result, log } = repo.run(['validate'])
		const error = await result.catch((e: unknown) => e)

		expect(error).toBeInstanceOf(TrussError)
		expect((error as TrussError).exitCode).toBe(1)
		expect((error as TrussError).message).toBe('3 declaration problems found')
		expect(log.mock.calls[0]?.[0]).toBe(
			[
				'.agents/truss/declaration.json has 3 problems',
				'  workflow: unknown key "workflow"',
				'  connections[0].between: set "a" is not declared in artifactSets',
				'  connections[0].between: set "b" is not declared in artifactSets',
			].join('\n'),
		)
	})

	it('fails when there is no declaration, pointing to truss init', async () => {
		const { result } = repo.run(['validate'])
		const error = await result.catch((e: unknown) => e)

		expect(error).toBeInstanceOf(TrussError)
		expect((error as TrussError).message).toBe(
			'no declaration at .agents/truss/declaration.json: run truss init to write one',
		)
	})
})
