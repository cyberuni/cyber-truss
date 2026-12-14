import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TrussError } from './cli-error.js'
import { validateDeclaration } from './declaration.js'
import { DECLARATION_PATH } from './descriptors.js'
import { EMPTY_DECLARATION } from './init.js'
import { createTestRepo } from './test-repo.js'

let repo: ReturnType<typeof createTestRepo>

beforeEach(() => {
	repo = createTestRepo('init')
})

afterEach(() => repo.cleanup())

const declarationAt = (dir: string) => join(dir, DECLARATION_PATH)

describe('truss init', () => {
	it('writes an empty declaration that parses and validates', async () => {
		const { result, log } = repo.run(['init'])
		await result

		const text = readFileSync(declarationAt(repo.root), 'utf8')
		expect(JSON.parse(text)).toEqual(EMPTY_DECLARATION)
		expect(text.endsWith('\n')).toBe(true)
		expect(validateDeclaration(repo.root)?.problems).toEqual([])
		expect(log.mock.calls[0]?.[0]).toBe(
			[
				'wrote .agents/truss/declaration.json',
				'declare the artifact sets, workflows, and connections there, then run truss validate',
			].join('\n'),
		)
	})

	it('names the schema it follows', () => {
		expect(EMPTY_DECLARATION).toMatchObject({
			$schema: 'https://cyberuni.github.io/cyber-truss/schemas/declaration.v1.json',
			schemaVersion: 1,
		})
	})

	it('writes at the repository root when run from a subfolder', async () => {
		mkdirSync(join(repo.root, '.git'))
		const sub = join(repo.root, 'packages', 'app')
		mkdirSync(sub, { recursive: true })

		const { result, log } = repo.run(['--json', 'init'], sub)
		await result

		expect(existsSync(declarationAt(repo.root))).toBe(true)
		expect(existsSync(declarationAt(sub))).toBe(false)
		expect(JSON.parse(log.mock.calls[0]?.[0])).toEqual({
			written: true,
			path: '../../.agents/truss/declaration.json',
			declaration: EMPTY_DECLARATION,
		})
	})

	it('takes a .git file, as a linked worktree has, as the repository root', async () => {
		writeFileSync(join(repo.root, '.git'), 'gitdir: /elsewhere\n')
		const sub = join(repo.root, 'src')
		mkdirSync(sub)

		const { result } = repo.run(['init'], sub)
		await result

		expect(existsSync(declarationAt(repo.root))).toBe(true)
	})

	it('writes in the current folder outside a repository', async () => {
		const sub = join(repo.root, 'loose')
		mkdirSync(sub)

		const { result } = repo.run(['init'], sub)
		await result

		expect(existsSync(declarationAt(sub))).toBe(true)
	})

	it('changes nothing and fails when a declaration exists', async () => {
		repo.write(DECLARATION_PATH, '{ "keep": "me" }')

		const { result } = repo.run(['init'])
		const error = await result.catch((e: unknown) => e)

		expect(error).toBeInstanceOf(TrussError)
		expect((error as TrussError).exitCode).toBe(1)
		expect((error as TrussError).message).toBe(
			'a declaration already exists at .agents/truss/declaration.json; nothing written. Run truss init --print to see what init would write',
		)
		expect(readFileSync(declarationAt(repo.root), 'utf8')).toBe('{ "keep": "me" }')
	})

	it('refuses when a declaration exists above the current folder', async () => {
		mkdirSync(join(repo.root, '.git'))
		repo.declare({})
		const sub = join(repo.root, 'src')
		mkdirSync(sub)

		const { result } = repo.run(['init'], sub)

		await expect(result).rejects.toThrow(/already exists at \.\.\/\.agents\/truss\/declaration\.json/)
		expect(existsSync(declarationAt(sub))).toBe(false)
	})

	it('ignores a declaration above the repository root, which belongs to no repository here', async () => {
		repo.declare({})
		const inner = join(repo.root, 'inner')
		mkdirSync(join(inner, '.git'), { recursive: true })

		const { result } = repo.run(['init'], inner)
		await result

		expect(existsSync(declarationAt(inner))).toBe(true)
		expect(validateDeclaration(inner)?.path).toBe(declarationAt(inner))
	})

	it('prints what it would write under --print, and writes nothing', async () => {
		repo.write(DECLARATION_PATH, '{ "keep": "me" }')

		const { result, log } = repo.run(['init', '--print'])
		await result

		expect(JSON.parse(log.mock.calls[0]?.[0])).toEqual(EMPTY_DECLARATION)
		expect(readFileSync(declarationAt(repo.root), 'utf8')).toBe('{ "keep": "me" }')
	})
})
