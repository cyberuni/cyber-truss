import type { Command } from 'commander'
import { TrussError } from '../cli-error.js'
import { output, printEmpty } from '../output.js'
import { type Selection, selectWorkflows } from '../select.js'

export function registerSelect(program: Command): void {
	program
		.command('select')
		.description('list the workflows a change runs and the controller of each set it touched; runs nothing')
		.argument('[paths...]', 'touched paths; default: the working tree against HEAD, untracked files included')
		.option('--set <name>', 'a set the change touched, by name (repeatable)', collect, [])
		.option('--base <ref>', 'with no paths: take the change as <ref>...HEAD, as a pull request sees it')
		.action((paths: string[], options: { set: string[]; base?: string }) => {
			const selection = selectWorkflows(process.cwd(), { paths, sets: options.set, base: options.base })

			if (selection.paths.length === 0 && selection.sets.length === 0) {
				printEmpty(
					'paths',
					'no touched paths: name paths, pass --set <name>, change a file in the working tree, or pass --base <ref>',
				)
				return
			}

			output(selection, () => renderText(selection))
			const count = selection.problems.length
			if (count > 0) throw new TrussError(`${plural(count, 'descriptor problem')} found`)
		})
}

function collect(value: string, previous: string[]): string[] {
	return [...previous, value]
}

function renderText({ sets, workflows, gaps, problems }: Selection): string {
	const lines = [`${plural(workflows.length, 'workflow')} selected for ${plural(sets.length, 'set')}`]
	if (sets.length > 0) {
		lines.push('sets:')
		const nameWidth = Math.max(...sets.map((s) => s.name.length))
		const controllerWidth = Math.max(...sets.map((s) => s.controller.length))
		for (const s of sets) {
			const touched = s.paths.length > 0 ? plural(s.paths.length, 'path') : 'named'
			lines.push(`  ${s.name.padEnd(nameWidth)}  ${s.controller.padEnd(controllerWidth)}  ${touched}`)
		}
	}
	if (workflows.length > 0) {
		lines.push('workflows:')
		const idWidth = Math.max(...workflows.map((w) => w.id.length))
		for (const w of workflows) {
			lines.push(`  ${w.id.padEnd(idWidth)}  ${w.roles.map((r) => `${r.role} ${r.set}`).join('; ')}`)
		}
	}
	if (gaps.length > 0) {
		lines.push('gaps:')
		for (const g of gaps)
			lines.push(g.kind === 'path' ? `  path ${g.path}: ${g.message}` : `  set ${g.set}: ${g.message}`)
	}
	if (problems.length > 0) {
		lines.push('problems:')
		for (const p of problems) lines.push(`  ${p.plugin}${p.path ? ` ${p.path}` : ''}: ${p.message}`)
	}
	return lines.join('\n')
}

function plural(count: number, noun: string) {
	return `${count} ${noun}${count === 1 ? '' : 's'}`
}
