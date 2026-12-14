import { relative } from 'node:path'
import type { Command } from 'commander'
import { TrussError } from '../cli-error.js'
import { type DeclarationProblem, validateDeclaration } from '../declaration.js'
import { DECLARATION_PATH } from '../descriptors.js'
import { output } from '../output.js'

export function registerValidate(program: Command): void {
	program
		.command('validate')
		.description('check the declaration against its schema and the descriptors its plugins supply')
		.action(() => {
			const cwd = process.cwd()
			const result = validateDeclaration(cwd)
			if (!result) throw new TrussError(`no declaration at ${DECLARATION_PATH}: run truss init to write one`)

			const path = relative(cwd, result.path)
			const { counts, problems } = result
			output({ valid: problems.length === 0, path, counts, problems }, () =>
				problems.length === 0 ? renderValid(path, counts) : renderProblems(path, problems),
			)
			if (problems.length > 0) {
				throw new TrussError(`${plural(problems.length, 'declaration problem')} found`)
			}
		})
}

function renderValid(path: string, counts: { artifactSets: number; workflows: number; connections: number }) {
	return `${path} is valid: ${plural(counts.artifactSets, 'artifact set')}, ${plural(counts.workflows, 'workflow')}, ${plural(counts.connections, 'connection')}`
}

function renderProblems(path: string, problems: DeclarationProblem[]) {
	return [
		`${path} has ${plural(problems.length, 'problem')}`,
		...problems.map((p) => (p.at ? `  ${p.at}: ${p.message}` : `  ${p.message}`)),
	].join('\n')
}

function plural(count: number, noun: string) {
	return `${count} ${noun}${count === 1 ? '' : 's'}`
}
