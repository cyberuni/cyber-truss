import { hashDescriptorFiles, LOCK_PATH, type LockEntry, readLock, unresolvedMessage } from './lock.js'
import {
	type Descriptor,
	type DescriptorProblem,
	findDeclaration,
	KINDS,
	parseDescriptor,
	readDeclaredPlugins,
	readInstalledDescriptors,
	resolveInstalled,
	sortProblems,
} from './plugins.js'

/**
 * Lists the Workflow and Controller descriptors the declaration's plugins supply.
 *
 * Each declared plugin is read from where it is installed, checked against the lock, or
 * read from the lock when nothing installed resolves it. This only reads the lock:
 * `truss sync` is its one writer, so a difference is reported, never silently resolved.
 */

interface DescriptorListing {
	declaration: { path: string; plugins: string[] } | undefined
	descriptors: Descriptor[]
	problems: DescriptorProblem[]
}

export function listDescriptors(cwd: string): DescriptorListing {
	const declarationFile = findDeclaration(cwd)
	if (!declarationFile) return { declaration: undefined, descriptors: [], problems: [] }

	const declared = readDeclaredPlugins(declarationFile)
	const locked = readLock(declared.root)?.plugins ?? {}
	const descriptors: Descriptor[] = []
	const problems: DescriptorProblem[] = []

	for (const plugin of declared.plugins) {
		const entry = locked[plugin]
		const installed = resolveInstalled(declared, plugin)
		if (typeof installed !== 'string') {
			if (entry && hashDescriptorFiles(installed.dir) !== entry.descriptorHash) {
				problems.push({
					plugin,
					message: `installed descriptors differ from ${LOCK_PATH}; run truss sync to record them`,
				})
				continue
			}
			if (!entry) problems.push({ plugin, message: `not in ${LOCK_PATH}; run truss sync to record it` })
			const read = readInstalledDescriptors(plugin, installed.dir)
			descriptors.push(...read.descriptors)
			problems.push(...read.problems)
		} else if (entry) {
			readLocked(plugin, entry, descriptors, problems)
		} else {
			problems.push({ plugin, message: unresolvedMessage(installed) })
		}
	}
	for (const plugin of Object.keys(locked)) {
		if (!declared.plugins.includes(plugin)) {
			problems.push({
				plugin,
				message: `in ${LOCK_PATH} but the declaration no longer names it; run truss sync to drop it`,
			})
		}
	}

	descriptors.sort((a, b) => a.id.localeCompare(b.id))
	return {
		declaration: { path: declarationFile, plugins: declared.plugins },
		descriptors,
		problems: sortProblems(problems),
	}
}

function readLocked(plugin: string, entry: LockEntry, descriptors: Descriptor[], problems: DescriptorProblem[]) {
	for (const [folder, kind] of KINDS) {
		for (const [name, raw] of Object.entries(entry[folder])) {
			const result = parseDescriptor(kind, plugin, name, raw)
			if (typeof result === 'string') {
				problems.push({ plugin, path: `${LOCK_PATH} ${folder}.${name}`, message: result })
			} else descriptors.push(result)
		}
	}
}
