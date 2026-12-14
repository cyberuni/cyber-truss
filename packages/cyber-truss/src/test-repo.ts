import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { vi } from 'vitest'
import { syncLock } from './lock.js'
import { setOutputFormat } from './output.js'
import { DECLARATION_PATH } from './plugins.js'
import { createProgram } from './program.js'

/**
 * A throwaway repository for one test: a temp folder, helpers to write a declaration and
 * install stub plugins into it, and a way to run the CLI with it as the working folder.
 * Fixtures are built here rather than committed, because `node_modules/` is gitignored.
 */
export function createTestRepo(prefix: string) {
	const root = mkdtempSync(join(tmpdir(), `truss-${prefix}-`))

	function write(path: string, content: unknown) {
		const file = join(root, path)
		mkdirSync(dirname(file), { recursive: true })
		writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content))
	}

	return {
		root,
		write,
		/** Writes the declaration, with `schemaVersion: 1` unless the fields override it. */
		declare(declaration: Record<string, unknown>) {
			write(DECLARATION_PATH, { schemaVersion: 1, ...declaration })
		},
		/** A stub plugin installed the way npm installs it: at node_modules/<package>. */
		installPlugin(pkg: string, files: Record<string, unknown>) {
			write(`node_modules/${pkg}/package.json`, { name: pkg, version: '1.0.0' })
			for (const [path, content] of Object.entries(files)) write(`node_modules/${pkg}/${path}`, content)
		},
		/** Records the installed plugins in the lock, as `truss sync` does; fails the test on a problem. */
		sync() {
			const { problems } = syncLock(root)
			if (problems.length > 0) throw new Error(`sync failed: ${JSON.stringify(problems)}`)
		},
		/** Runs `truss <args>` with `cwd` (default: the repo root) as the working folder. */
		run(args: string[], cwd: string = root) {
			vi.spyOn(process, 'cwd').mockReturnValue(cwd)
			const log = vi.spyOn(console, 'log').mockImplementation(() => {})
			const result = createProgram('1.2.3').parseAsync(['node', 'truss', ...args])
			return { result, log }
		},
		cleanup() {
			rmSync(root, { recursive: true, force: true })
			setOutputFormat('text')
			vi.restoreAllMocks()
		},
	}
}

export const implementWorkflow = {
	schemaVersion: 1,
	reads: ['spec'],
	owns: ['code'],
	outputs: [],
	skill: 'implement-workflow',
}

export const specController = { schemaVersion: 1, holds: 'spec', skill: 'spec-controller' }
