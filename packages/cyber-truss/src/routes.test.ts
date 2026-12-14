import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listDescriptors } from './descriptors.js'
import { LOCK_PATH, syncLock } from './lock.js'
import { createTestRepo, implementWorkflow, specController } from './test-repo.js'

let repo: ReturnType<typeof createTestRepo>

beforeEach(() => {
	repo = createTestRepo('routes')
})

afterEach(() => repo.cleanup())

const readLock = () => JSON.parse(readFileSync(join(repo.root, LOCK_PATH), 'utf8'))
const sddFiles = {
	'truss/workflows/implement-workflow.json': implementWorkflow,
	'truss/controllers/spec-controller.json': specController,
}

describe('the Claude Code route', () => {
	it('resolves a plugin npm does not find through its user install record', () => {
		repo.declare({ workflows: ['sdd:implement-workflow'] })
		repo.installClaudePlugin('sdd@cyber-uni', sddFiles, { version: '2.3.0' })

		syncLock(repo.root)

		expect(readLock().plugins.sdd).toMatchObject({
			version: '2.3.0',
			route: { kind: 'claude-code', locator: 'sdd@cyber-uni' },
			workflows: { 'implement-workflow': implementWorkflow },
		})
		expect(listDescriptors(repo.root)).toMatchObject({
			problems: [],
			descriptors: [{ id: 'sdd:implement-workflow' }, { id: 'sdd:spec-controller' }],
		})
	})

	it('prefers npm, whose record lives in the repository', () => {
		repo.declare({ workflows: ['sdd:implement-workflow'] })
		repo.installPlugin('sdd', sddFiles)
		repo.installClaudePlugin('sdd@cyber-uni', sddFiles)

		syncLock(repo.root)

		expect(readLock().plugins.sdd.route).toEqual({ kind: 'npm', locator: 'sdd' })
	})

	it('reports drift against the lock for a plugin it resolves', () => {
		repo.declare({ workflows: ['sdd:implement-workflow'] })
		const installPath = repo.installClaudePlugin('sdd@cyber-uni', sddFiles)
		repo.sync()
		repo.write(join(installPath, 'truss/workflows/implement-workflow.json').slice(repo.root.length + 1), {
			...implementWorkflow,
			owns: ['code', 'agent'],
		})

		expect(listDescriptors(repo.root).problems).toEqual([
			{ plugin: 'sdd', message: `installed descriptors differ from ${LOCK_PATH}; run truss sync to record them` },
		])
	})

	it('ignores a record that is not user scope, whose shape is unverified', () => {
		repo.declare({ workflows: ['sdd:implement-workflow'] })
		repo.installClaudePlugin('sdd@cyber-uni', sddFiles, { scope: 'project' })

		expect(syncLock(repo.root).problems).toEqual([
			{
				plugin: 'sdd',
				message: `package sdd is not installed (no node_modules/sdd found), Claude Code records no user install of sdd, and it is not in ${LOCK_PATH}`,
			},
		])
	})

	it('ignores a record whose install folder is gone', () => {
		repo.declare({ workflows: ['sdd:implement-workflow'] })
		const installPath = repo.installClaudePlugin('sdd@cyber-uni', sddFiles)
		rmSync(installPath, { recursive: true })

		expect(syncLock(repo.root).problems).toHaveLength(1)
	})

	it('refuses to pick between two marketplaces that install the same name', () => {
		repo.declare({ workflows: ['sdd:implement-workflow'] })
		repo.installClaudePlugin('sdd@cyber-uni', sddFiles)
		repo.installClaudePlugin('sdd@elsewhere', sddFiles)

		expect(syncLock(repo.root).problems).toEqual([
			{
				plugin: 'sdd',
				message: `package sdd is not installed (no node_modules/sdd found), Claude Code has user installs of sdd from several marketplaces (sdd@cyber-uni, sdd@elsewhere), and it is not in ${LOCK_PATH}`,
			},
		])
	})

	it('reads a plugin installed nowhere from the lock', () => {
		repo.declare({ workflows: ['sdd:implement-workflow'] })
		const installPath = repo.installClaudePlugin('sdd@cyber-uni', sddFiles)
		repo.sync()
		rmSync(installPath, { recursive: true })

		expect(listDescriptors(repo.root)).toMatchObject({
			problems: [],
			descriptors: [{ id: 'sdd:implement-workflow' }, { id: 'sdd:spec-controller' }],
		})
	})
})

describe('truss sync and truss descriptors across routes', () => {
	it('locks a Claude Code install, then lists it from the lock once it is gone', async () => {
		repo.declare({ workflows: ['sdd:implement-workflow'] })
		const installPath = repo.installClaudePlugin('sdd@cyber-uni', sddFiles)

		const synced = repo.run(['--json', 'sync'])
		await synced.result
		expect(JSON.parse(synced.log.mock.calls[0]?.[0]).items).toEqual([{ plugin: 'sdd', change: 'added' }])

		rmSync(installPath, { recursive: true })
		const listed = repo.run(['--json', 'descriptors'])
		await listed.result
		expect(JSON.parse(listed.log.mock.calls.at(-1)?.[0])).toMatchObject({
			count: 2,
			problems: [],
			items: [{ id: 'sdd:implement-workflow' }, { id: 'sdd:spec-controller' }],
		})
	})

	it('fails truss descriptors with exit 1 on drift', async () => {
		repo.declare({ workflows: ['sdd:implement-workflow'] })
		const installPath = repo.installClaudePlugin('sdd@cyber-uni', sddFiles)
		repo.sync()
		repo.write(join(installPath, 'truss/controllers/spec-controller.json').slice(repo.root.length + 1), {
			...specController,
			holds: 'other',
		})

		const { result } = repo.run(['descriptors'])

		await expect(result).rejects.toMatchObject({ exitCode: 1, message: '1 descriptor problem found' })
	})
})
