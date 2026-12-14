import type { Command } from 'commander'
import { TrussError } from '../cli-error.js'
import { LOCK_PATH, syncLock } from '../lock.js'
import { output } from '../output.js'

export function registerSync(program: Command): void {
	program
		.command('sync')
		.description(`record the descriptors of the declared plugins installed here in ${LOCK_PATH}`)
		.action(() => {
			const { changes, problems, locked } = syncLock(process.cwd())
			const items = { path: LOCK_PATH, count: changes.length, entity: 'plugins', items: changes }
			const width = Math.max(0, ...changes.map((c) => c.plugin.length))
			const lines = changes.map((c) => `  ${c.plugin.padEnd(width)}  ${c.change}`)

			if (problems.length > 0) {
				output({ ...items, problems }, () =>
					[
						`${LOCK_PATH} not written`,
						'problems:',
						...problems.map((p) => `  ${p.plugin}${p.path ? ` ${p.path}` : ''}: ${p.message}`),
					].join('\n'),
				)
				throw new TrussError(`${plural(problems.length, 'problem')} found; ${LOCK_PATH} not written`)
			}
			output(items, () => [`wrote ${LOCK_PATH}: ${plural(locked, 'plugin')} locked`, ...lines].join('\n'))
		})
}

function plural(count: number, noun: string) {
	return `${count} ${noun}${count === 1 ? '' : 's'}`
}
