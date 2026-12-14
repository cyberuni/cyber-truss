import type { Command } from 'commander'
import { TrussError } from '../cli-error.js'
import { listDescriptors } from '../descriptors.js'
import { output, printEmpty } from '../output.js'
import { DECLARATION_PATH, type Descriptor, type DescriptorProblem } from '../plugins.js'

export function registerDescriptors(program: Command): void {
	program
		.command('descriptors')
		.description('list the Workflow and Controller descriptors supplied by the plugins the declaration names')
		.action(() => {
			const { declaration, descriptors, problems } = listDescriptors(process.cwd())

			if (!declaration) {
				printEmpty(
					'descriptors',
					`no declaration at ${DECLARATION_PATH}: declare the workflows and controllers the repository runs there`,
				)
				return
			}
			if (declaration.plugins.length === 0) {
				printEmpty('descriptors', `the declaration at ${DECLARATION_PATH} names no plugin`)
				return
			}

			output({ count: descriptors.length, entity: 'descriptors', items: descriptors, problems }, () =>
				renderText(descriptors, problems),
			)
			if (problems.length > 0) {
				throw new TrussError(`${problems.length} descriptor problem${problems.length === 1 ? '' : 's'} found`)
			}
		})
}

function renderText(descriptors: Descriptor[], problems: DescriptorProblem[]): string {
	const lines = [`${descriptors.length} descriptor${descriptors.length === 1 ? '' : 's'} found`]
	const idWidth = Math.max(0, ...descriptors.map((d) => d.id.length))
	const kindWidth = 'controller'.length
	for (const d of descriptors) {
		lines.push(`${d.id.padEnd(idWidth)}  ${d.kind.padEnd(kindWidth)}  ${describeRoles(d)}`.trimEnd())
	}
	if (problems.length > 0) {
		lines.push('problems:')
		for (const p of problems) lines.push(`  ${p.plugin}${p.path ? ` ${p.path}` : ''}: ${p.message}`)
	}
	return lines.join('\n')
}

function describeRoles(d: Descriptor): string {
	if (d.kind === 'controller') return `holds ${d.holds}`
	return (['reads', 'owns', 'outputs'] as const)
		.filter((role) => d[role].length > 0)
		.map((role) => `${role} ${d[role].join(', ')}`)
		.join('; ')
}
