import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import type { Command } from 'commander'
import { TrussError } from '../cli-error.js'
import { DECLARATION_PATH, findDeclaration } from '../descriptors.js'
import { EMPTY_DECLARATION } from '../init.js'
import { output } from '../output.js'
import { findRepositoryRoot } from '../repository.js'

export function registerInit(program: Command): void {
	program
		.command('init')
		.description(`write an empty declaration at ${DECLARATION_PATH} in the repository root`)
		.option('--print', 'print what init would write, and write nothing')
		.action((options: { print?: boolean }) => {
			const text = `${JSON.stringify(EMPTY_DECLARATION, null, 2)}\n`
			if (options.print) {
				output(EMPTY_DECLARATION, () => text.trimEnd())
				return
			}

			const cwd = process.cwd()
			const existing = findDeclaration(cwd)
			if (existing) {
				throw new TrussError(
					`a declaration already exists at ${relative(cwd, existing)}; nothing written. Run truss init --print to see what init would write`,
				)
			}

			const file = join(findRepositoryRoot(cwd), DECLARATION_PATH)
			mkdirSync(dirname(file), { recursive: true })
			writeFileSync(file, text, { flag: 'wx' })

			const path = relative(cwd, file)
			output({ written: true, path, declaration: EMPTY_DECLARATION }, () =>
				[`wrote ${path}`, 'declare the artifact sets, workflows, and connections there, then run truss validate'].join(
					'\n',
				),
			)
		})
}
