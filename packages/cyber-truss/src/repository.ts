import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

/**
 * The nearest folder at or above `cwd` that holds a `.git` entry, a folder in a plain
 * clone and a file in a linked worktree; `cwd` itself outside a repository.
 */
export function findRepositoryRoot(cwd: string): string {
	for (let dir = cwd; ; dir = dirname(dir)) {
		if (isRepositoryRoot(dir)) return dir
		if (dirname(dir) === dir) return cwd
	}
}

/** Whether `dir` holds a `.git` entry: a folder in a plain clone, a file in a linked worktree. */
export function isRepositoryRoot(dir: string): boolean {
	return existsSync(join(dir, '.git'))
}
