import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TrussError } from './cli-error.js'
import { selectWorkflows } from './select.js'
import { createTestRepo, implementWorkflow, specController } from './test-repo.js'

let repo: ReturnType<typeof createTestRepo>

beforeEach(() => {
	repo = createTestRepo('select')
})

afterEach(() => repo.cleanup())

const codeController = { schemaVersion: 1, holds: 'code', skill: 'code-controller' }
const docsUpdate = { schemaVersion: 1, reads: ['spec'], owns: ['docs'], outputs: [], skill: 'docs-update' }

/** spec → implement-workflow → code, and spec → docs-update → docs; a `notes` set nothing declares. */
function setUp(workflows: unknown[] = ['sdd:implement-workflow', 'sdd:docs-update']) {
	repo.declare({
		artifactSets: {
			spec: { axis: 'unit-of-change', members: ['.agents/spec/**/*.md'], controller: 'sdd:spec-controller' },
			code: { axis: 'unit-of-change', members: ['src/**/*.ts'], controller: 'sdd:code-controller' },
			docs: { axis: 'unit-of-change', members: ['docs/**/*.md'], controller: 'local:docs' },
			notes: { axis: 'unit-of-change', members: ['notes/*.md'], controller: 'local:docs' },
		},
		controllers: { docs: { command: 'pnpm docs:check' } },
		workflows,
	})
	repo.installPlugin('sdd', {
		'truss/workflows/implement-workflow.json': implementWorkflow,
		'truss/workflows/docs-update.json': docsUpdate,
		'truss/workflows/unlisted.json': { schemaVersion: 1, reads: ['code'], owns: [], outputs: [] },
		'truss/controllers/spec-controller.json': specController,
		'truss/controllers/code-controller.json': codeController,
	})
	repo.sync()
}

describe(selectWorkflows.name, () => {
	it('selects every enabled workflow with a role in the set a path falls in', () => {
		setUp()

		expect(selectWorkflows(repo.root, { paths: ['.agents/spec/login.md'] })).toEqual({
			paths: ['.agents/spec/login.md'],
			sets: [{ name: 'spec', controller: 'sdd:spec-controller', paths: ['.agents/spec/login.md'] }],
			workflows: [
				{ id: 'sdd:docs-update', roles: [{ set: 'spec', role: 'reads' }] },
				{ id: 'sdd:implement-workflow', roles: [{ set: 'spec', role: 'reads' }] },
			],
			gaps: [],
			problems: [],
		})
	})

	it('names the role the touched set has in each workflow', () => {
		setUp()

		expect(selectWorkflows(repo.root, { paths: ['src/login.ts'] }).workflows).toEqual([
			{ id: 'sdd:implement-workflow', roles: [{ set: 'code', role: 'owns' }] },
		])
	})

	it('never selects an installed workflow the declaration does not enable', () => {
		setUp()

		const ids = selectWorkflows(repo.root, { paths: ['src/login.ts'] }).workflows.map((w) => w.id)

		expect(ids).not.toContain('sdd:unlisted')
	})

	it('reports a path in no declared set, instead of dropping it', () => {
		setUp()

		expect(selectWorkflows(repo.root, { paths: ['README.md'] })).toMatchObject({
			sets: [],
			workflows: [],
			gaps: [{ kind: 'path', path: 'README.md', message: 'in no declared set' }],
		})
	})

	it('reports an affected set no enabled workflow declares', () => {
		setUp()

		expect(selectWorkflows(repo.root, { paths: ['notes/today.md'] })).toMatchObject({
			sets: [{ name: 'notes', controller: 'local:docs', paths: ['notes/today.md'] }],
			workflows: [],
			gaps: [{ kind: 'set', set: 'notes', message: 'no enabled workflow declares a role for it' }],
		})
	})

	it('puts a path in every set whose members match it', () => {
		setUp()
		repo.declare({
			artifactSets: {
				code: { axis: 'unit-of-change', members: ['src/**/*.ts'], controller: 'sdd:code-controller' },
				ts: { axis: 'governance-target', members: ['**/*.ts'], controller: 'local:tsc' },
			},
			controllers: { tsc: { command: 'pnpm typecheck' } },
			workflows: ['sdd:implement-workflow'],
		})

		expect(selectWorkflows(repo.root, { paths: ['src/a.ts'] }).sets.map((s) => s.name)).toEqual(['code', 'ts'])
	})

	it('maps a workflow set through its bind', () => {
		setUp([{ id: 'sdd:implement-workflow', bind: { spec: 'docs' } }])

		expect(selectWorkflows(repo.root, { paths: ['docs/guide.md'] }).workflows).toEqual([
			{ id: 'sdd:implement-workflow', roles: [{ set: 'docs', role: 'reads' }] },
		])
	})

	it('takes set names through sets, with no path', () => {
		setUp()

		expect(selectWorkflows(repo.root, { sets: ['code'] })).toMatchObject({
			paths: [],
			sets: [{ name: 'code', controller: 'sdd:code-controller', paths: [] }],
			workflows: [{ id: 'sdd:implement-workflow', roles: [{ set: 'code', role: 'owns' }] }],
		})
	})

	it('refuses an undeclared set name as a usage error', () => {
		setUp()

		expect(() => selectWorkflows(repo.root, { sets: ['nope'] })).toThrow(
			expect.objectContaining({ exitCode: 2, message: 'no set "nope" is declared' }),
		)
	})

	it('reads paths relative to the working folder, and reports them from the repository root', () => {
		setUp()
		const cwd = join(repo.root, 'src')
		mkdirSync(cwd, { recursive: true })

		expect(selectWorkflows(cwd, { paths: ['login.ts'] }).paths).toEqual(['src/login.ts'])
	})

	it('carries descriptor problems through', () => {
		setUp()
		repo.installPlugin('sdd', { 'truss/workflows/implement-workflow.json': '{' })

		expect(selectWorkflows(repo.root, { paths: ['src/a.ts'] }).problems).not.toEqual([])
	})
})

describe('selectWorkflows with paths from git', () => {
	const git = (...args: string[]) =>
		execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo.root, stdio: 'pipe' })

	beforeEach(() => {
		setUp()
		git('init', '-q', '-b', 'main')
		repo.write('src/a.ts', 'export {}')
		git('add', '.')
		git('commit', '-q', '-m', 'init')
	})

	it('uses the working tree against HEAD, untracked files included, when no path is given', () => {
		repo.write('src/a.ts', 'export const a = 1')
		repo.write('.agents/spec/new.md', '# new')

		expect(selectWorkflows(repo.root, {}).paths).toEqual(['.agents/spec/new.md', 'src/a.ts'])
	})

	it('uses <base>...HEAD under base', () => {
		git('switch', '-q', '-c', 'topic')
		repo.write('.agents/spec/x.md', '# x')
		git('add', '.')
		git('commit', '-q', '-m', 'spec')
		repo.write('src/a.ts', 'export const uncommitted = 1')

		expect(selectWorkflows(repo.root, { base: 'main' }).paths).toEqual(['.agents/spec/x.md'])
	})

	it('fails with the git error when base does not exist', () => {
		expect(() => selectWorkflows(repo.root, { base: 'nope' })).toThrow(TrussError)
	})
})

describe('truss select', () => {
	it('prints the selection under --json', async () => {
		setUp()

		const { result, log } = repo.run(['--json', 'select', 'src/a.ts', 'README.md'])
		await result

		expect(JSON.parse(log.mock.calls[0]?.[0])).toMatchObject({
			paths: ['README.md', 'src/a.ts'],
			workflows: [{ id: 'sdd:implement-workflow' }],
			gaps: [{ kind: 'path', path: 'README.md' }],
		})
	})

	it('prints sets, workflows, and gaps in text mode', async () => {
		setUp()

		const { result, log } = repo.run(['select', '--set', 'spec', 'notes/a.md'])
		await result

		expect(log.mock.calls[0]?.[0]).toBe(
			[
				'2 workflows selected for 2 sets',
				'sets:',
				'  notes  local:docs           1 path',
				'  spec   sdd:spec-controller  named',
				'workflows:',
				'  sdd:docs-update         reads spec',
				'  sdd:implement-workflow  reads spec',
				'gaps:',
				'  set notes: no enabled workflow declares a role for it',
			].join('\n'),
		)
	})

	it('names the empty state when nothing was touched', async () => {
		setUp()
		execFileSync('git', ['init', '-q'], { cwd: repo.root })
		execFileSync('git', ['add', '.'], { cwd: repo.root })
		execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'i'], { cwd: repo.root })

		const { result, log } = repo.run(['select'])
		await result

		expect(log.mock.calls[0]?.[0]).toMatch(/^0 paths found\nno touched paths: /)
	})

	it('fails with exit 1 when descriptors have problems, after printing what it could', async () => {
		setUp()
		repo.installPlugin('sdd', { 'truss/workflows/implement-workflow.json': '{' })

		const { result } = repo.run(['select', 'src/a.ts'])

		await expect(result).rejects.toMatchObject({ exitCode: 1 })
	})
})

describe('the built CLI', () => {
	const cli = join(import.meta.dirname, '..', 'dist', 'cli.js')

	it('selects workflows and controllers for a touched path, end to end', () => {
		if (!existsSync(cli)) throw new Error(`${cli} is missing: run pnpm ct build first`)
		setUp()

		const out = execFileSync(process.execPath, [cli, '--json', 'select', '.agents/spec/login.md'], {
			cwd: repo.root,
			env: { ...process.env, CLAUDE_CONFIG_DIR: join(repo.root, '.home', '.claude') },
		})

		expect(JSON.parse(out.toString())).toMatchObject({
			sets: [{ name: 'spec', controller: 'sdd:spec-controller' }],
			workflows: [{ id: 'sdd:docs-update' }, { id: 'sdd:implement-workflow' }],
			gaps: [],
			problems: [],
		})
	})
})
