import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TrussError } from './cli-error.js'
import { listDescriptors } from './descriptors.js'
import { hashDescriptorFiles, LOCK_PATH, syncLock } from './lock.js'
import { createTestRepo, implementWorkflow, specController } from './test-repo.js'

let repo: ReturnType<typeof createTestRepo>
let root: string

beforeEach(() => {
	repo = createTestRepo('lock')
	root = repo.root
})

afterEach(() => repo.cleanup())

const readLock = () => JSON.parse(readFileSync(join(root, LOCK_PATH), 'utf8'))
const uninstall = (pkg: string) => rmSync(join(root, 'node_modules', pkg), { recursive: true, force: true })

function declareSdd() {
	repo.declare({
		plugins: { sdd: { npm: 'cyber-sdd-2' } },
		artifactSets: { spec: { axis: 'unit-of-change', members: [], controller: 'sdd:spec-controller' } },
		workflows: ['sdd:implement-workflow'],
	})
	repo.installPlugin('cyber-sdd-2', {
		'truss/workflows/implement-workflow.json': implementWorkflow,
		'truss/controllers/spec-controller.json': specController,
	})
}

describe(hashDescriptorFiles.name, () => {
	it('hashes the files under truss/ by relative path and bytes, as sha256', () => {
		repo.installPlugin('a', { 'truss/workflows/w.json': implementWorkflow })
		repo.installPlugin('b', { 'truss/workflows/w.json': implementWorkflow, 'other/x.json': { y: 1 } })

		const a = hashDescriptorFiles(join(root, 'node_modules/a'))
		expect(a).toMatch(/^sha256:[0-9a-f]{64}$/)
		expect(hashDescriptorFiles(join(root, 'node_modules/b'))).toBe(a)
	})

	it('changes when a descriptor changes, is added, or is renamed', () => {
		repo.installPlugin('a', { 'truss/workflows/w.json': implementWorkflow })
		const before = hashDescriptorFiles(join(root, 'node_modules/a'))

		repo.installPlugin('changed', { 'truss/workflows/w.json': { ...implementWorkflow, owns: ['code', 'agent'] } })
		repo.installPlugin('added', {
			'truss/workflows/w.json': implementWorkflow,
			'truss/controllers/c.json': specController,
		})
		repo.installPlugin('renamed', { 'truss/workflows/v.json': implementWorkflow })

		for (const pkg of ['changed', 'added', 'renamed']) {
			expect(hashDescriptorFiles(join(root, 'node_modules', pkg))).not.toBe(before)
		}
	})
})

describe(syncLock.name, () => {
	it('writes one entry per declared plugin, copying every descriptor it ships', () => {
		declareSdd()

		syncLock(root)

		expect(readLock()).toEqual({
			lockfileVersion: 1,
			plugins: {
				sdd: {
					version: '1.0.0',
					route: { kind: 'npm', locator: 'cyber-sdd-2' },
					descriptorHash: hashDescriptorFiles(join(root, 'node_modules/cyber-sdd-2')),
					workflows: { 'implement-workflow': implementWorkflow },
					controllers: { 'spec-controller': specController },
				},
			},
		})
	})

	it('leaves out an installed plugin the declaration does not use', () => {
		declareSdd()
		repo.installPlugin('unused', { 'truss/workflows/w.json': implementWorkflow })

		syncLock(root)

		expect(Object.keys(readLock().plugins)).toEqual(['sdd'])
	})

	it('drops a locked plugin the declaration no longer names', () => {
		declareSdd()
		syncLock(root)
		repo.declare({ workflows: [] })

		const result = syncLock(root)

		expect(readLock().plugins).toEqual({})
		expect(result.changes).toEqual([{ plugin: 'sdd', change: 'removed' }])
	})

	it('keeps the locked entry of a plugin that is not installed here', () => {
		declareSdd()
		syncLock(root)
		const locked = readLock()
		uninstall('cyber-sdd-2')

		const result = syncLock(root)

		expect(readLock()).toEqual(locked)
		expect(result.changes).toEqual([{ plugin: 'sdd', change: 'kept' }])
	})

	it('records an upgraded plugin and says it was updated', () => {
		declareSdd()
		syncLock(root)
		repo.installPlugin('cyber-sdd-2', {
			'truss/workflows/implement-workflow.json': { ...implementWorkflow, owns: ['code', 'agent'] },
		})

		const result = syncLock(root)

		expect(readLock().plugins.sdd.workflows['implement-workflow'].owns).toEqual(['code', 'agent'])
		expect(result.changes).toEqual([{ plugin: 'sdd', change: 'updated' }])
	})

	it('writes nothing when a declared plugin resolves nowhere', () => {
		repo.declare({ workflows: ['gone:x'] })

		const result = syncLock(root)

		expect(existsSync(join(root, LOCK_PATH))).toBe(false)
		expect(result.problems).toEqual([
			{
				plugin: 'gone',
				message: `package gone is not installed (no node_modules/gone found), Claude Code records no user install of gone, and it is not in ${LOCK_PATH}`,
			},
		])
	})

	it('writes nothing when an installed descriptor is malformed', () => {
		declareSdd()
		repo.installPlugin('cyber-sdd-2', { 'truss/workflows/broken.json': '{' })

		const result = syncLock(root)

		expect(existsSync(join(root, LOCK_PATH))).toBe(false)
		expect(result.problems).toEqual([{ plugin: 'sdd', path: 'truss/workflows/broken.json', message: 'not valid JSON' }])
	})
})

describe('listDescriptors with a lock', () => {
	it('lists an installed plugin whose descriptors match the lock, with no problem', () => {
		declareSdd()
		syncLock(root)

		expect(listDescriptors(root)).toMatchObject({
			problems: [],
			descriptors: [{ id: 'sdd:implement-workflow' }, { id: 'sdd:spec-controller' }],
		})
	})

	it('reads a plugin that is not installed from the lock', () => {
		declareSdd()
		syncLock(root)
		uninstall('cyber-sdd-2')

		expect(listDescriptors(root)).toMatchObject({
			problems: [],
			descriptors: [
				{ id: 'sdd:implement-workflow', kind: 'workflow', plugin: 'sdd', reads: ['spec'], owns: ['code'] },
				{ id: 'sdd:spec-controller', kind: 'controller', plugin: 'sdd', holds: 'spec' },
			],
		})
	})

	it('reports drift, and lists neither copy, when the installed descriptors differ from the lock', () => {
		declareSdd()
		syncLock(root)
		repo.installPlugin('cyber-sdd-2', {
			'truss/workflows/implement-workflow.json': { ...implementWorkflow, owns: ['code', 'agent'] },
		})

		const result = listDescriptors(root)

		expect(result.descriptors).toEqual([])
		expect(result.problems).toEqual([
			{
				plugin: 'sdd',
				message: `installed descriptors differ from ${LOCK_PATH}; run truss sync to record them`,
			},
		])
	})

	it('reports an installed plugin missing from the lock, and still lists it', () => {
		declareSdd()

		const result = listDescriptors(root)

		expect(result.descriptors.map((d) => d.id)).toEqual(['sdd:implement-workflow', 'sdd:spec-controller'])
		expect(result.problems).toEqual([{ plugin: 'sdd', message: `not in ${LOCK_PATH}; run truss sync to record it` }])
	})

	it('reports a locked plugin the declaration no longer names', () => {
		declareSdd()
		syncLock(root)
		repo.declare({ workflows: [] })

		expect(listDescriptors(root).problems).toEqual([
			{ plugin: 'sdd', message: `in ${LOCK_PATH} but the declaration no longer names it; run truss sync to drop it` },
		])
	})

	it('reports a malformed descriptor copied into the lock', () => {
		declareSdd()
		syncLock(root)
		uninstall('cyber-sdd-2')
		const lock = readLock()
		lock.plugins.sdd.controllers['spec-controller'] = { skill: 'x' }
		repo.write(LOCK_PATH, lock)

		expect(listDescriptors(root).problems).toEqual([
			{ plugin: 'sdd', path: `${LOCK_PATH} controllers.spec-controller`, message: '`holds` must be a set name' },
		])
	})

	it('fails on a lock that is not valid JSON, naming the file', () => {
		declareSdd()
		repo.write(LOCK_PATH, '{ nope')

		expect(() => listDescriptors(root)).toThrow(TrussError)
		expect(() => listDescriptors(root)).toThrow(/\.agents\/truss\/lock\.json/)
	})

	it('fails on a lock with an unsupported lockfileVersion', () => {
		declareSdd()
		repo.write(LOCK_PATH, { lockfileVersion: 2, plugins: {} })

		expect(() => listDescriptors(root)).toThrow(/lockfileVersion 2/)
	})
})

describe('truss sync', () => {
	it('writes the lock and reports each plugin as JSON under --json', async () => {
		declareSdd()

		const { result, log } = repo.run(['--json', 'sync'])
		await result

		expect(JSON.parse(log.mock.calls[0]?.[0])).toEqual({
			path: LOCK_PATH,
			count: 1,
			entity: 'plugins',
			items: [{ plugin: 'sdd', change: 'added' }],
		})
		expect(readLock().plugins.sdd.version).toBe('1.0.0')
	})

	it('says what it wrote in text mode', async () => {
		declareSdd()

		const { result, log } = repo.run(['sync'])
		await result

		expect(log.mock.calls[0]?.[0]).toBe([`wrote ${LOCK_PATH}: 1 plugin locked`, '  sdd  added'].join('\n'))
	})

	it('fails without writing, and lists the problems, when a plugin cannot be locked', async () => {
		repo.declare({ workflows: ['gone:x'] })

		const { result, log } = repo.run(['--json', 'sync'])
		const error = await result.catch((e: unknown) => e)

		expect(error).toBeInstanceOf(TrussError)
		expect((error as TrussError).message).toBe(`1 problem found; ${LOCK_PATH} not written`)
		expect(JSON.parse(log.mock.calls[0]?.[0]).problems).toHaveLength(1)
		expect(existsSync(join(root, LOCK_PATH))).toBe(false)
	})

	it('fails with a hint when there is no declaration', async () => {
		const { result } = repo.run(['sync'])

		await expect(result).rejects.toThrow(/no declaration at \.agents\/truss\/declaration\.json: run truss init/)
	})
})
