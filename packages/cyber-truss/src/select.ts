import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { matchesGlob, relative, resolve, sep } from 'node:path'
import { EXIT_USAGE, TrussError } from './cli-error.js'
import { listDescriptors } from './descriptors.js'
import { DECLARATION_PATH, type DescriptorProblem, findDeclaration, isRecord, readDeclaredPlugins } from './plugins.js'

/**
 * Selection: which workflows a change runs, and which controller holds each set it touched.
 *
 * Every enabled workflow that declares a role for a touched set picks the change up
 * (https://cyberuni.github.io/cyber-truss/model/workflow/). The lookup is over the
 * declaration and the descriptors, never a judgement, and nothing is run.
 */

type Role = 'reads' | 'owns' | 'outputs'

interface SelectedSet {
	name: string
	controller: string
	/** The touched paths that fall in the set; empty when it was named with `--set`. */
	paths: string[]
}

interface SelectedWorkflow {
	id: string
	roles: Array<{ set: string; role: Role }>
}

type Gap = { kind: 'path'; path: string; message: string } | { kind: 'set'; set: string; message: string }

export interface Selection {
	paths: string[]
	sets: SelectedSet[]
	workflows: SelectedWorkflow[]
	gaps: Gap[]
	problems: DescriptorProblem[]
}

interface SelectInput {
	/** Touched paths, relative to `cwd`. */
	paths?: string[]
	/** Set names, entering the lookup at the set stage. */
	sets?: string[]
	/** With no paths and no sets: the change is `<base>...HEAD` instead of the working tree. */
	base?: string
}

const ROLES: Role[] = ['reads', 'owns', 'outputs']

export function selectWorkflows(cwd: string, input: SelectInput): Selection {
	const file = findDeclaration(cwd)
	if (!file) throw new TrussError(`no declaration at ${DECLARATION_PATH}: run truss init to write one`)
	const { root } = readDeclaredPlugins(file)
	const declaration = readSelectionFields(file)

	const named = input.sets ?? []
	for (const name of named) {
		if (!declaration.sets.has(name)) throw new TrussError(`no set "${name}" is declared`, { exitCode: EXIT_USAGE })
	}
	const given = input.paths ?? []
	const paths = (
		given.length > 0 || named.length > 0 ? given.map((p) => toRootPath(root, cwd, p)) : changedPaths(root, input.base)
	).sort()

	const affected = new Map<string, string[]>(named.map((name) => [name, []]))
	const gaps: Gap[] = []
	for (const path of paths) {
		let inSome = false
		for (const [name, set] of declaration.sets) {
			if (!set.members.some((glob) => matchesGlob(path, glob))) continue
			inSome = true
			affected.set(name, [...(affected.get(name) ?? []), path])
		}
		if (!inSome) gaps.push({ kind: 'path', path, message: 'in no declared set' })
	}

	const { descriptors, problems } = listDescriptors(cwd)
	const workflows: SelectedWorkflow[] = []
	for (const { id, bind } of declaration.workflows) {
		const descriptor = descriptors.find((d) => d.id === id)
		if (descriptor?.kind !== 'workflow') continue
		const roles: SelectedWorkflow['roles'] = []
		for (const role of ROLES) {
			for (const own of descriptor[role]) {
				const set = bind[own] ?? own
				if (affected.has(set)) roles.push({ set, role })
			}
		}
		if (roles.length > 0) workflows.push({ id, roles })
	}
	workflows.sort((a, b) => a.id.localeCompare(b.id))

	const sets = [...affected.keys()].sort().map((name) => ({
		name,
		controller: declaration.sets.get(name)?.controller ?? '',
		paths: affected.get(name) ?? [],
	}))
	for (const { name } of sets) {
		if (!workflows.some((w) => w.roles.some((r) => r.set === name))) {
			gaps.push({ kind: 'set', set: name, message: 'no enabled workflow declares a role for it' })
		}
	}

	return { paths, sets, workflows, gaps, problems }
}

/** A path given relative to `cwd`, as the repository-relative form set members are written in. */
function toRootPath(root: string, cwd: string, path: string): string {
	return relative(root, resolve(cwd, path)).split(sep).join('/')
}

/**
 * The paths a change touched, relative to `root`: the working tree against `HEAD` with
 * untracked files, or `<base>...HEAD`, the view a pull request has.
 */
function changedPaths(root: string, base: string | undefined): string[] {
	const lines = (args: string[]) => git(root, args).split('\n').filter(Boolean)
	if (base) return lines(['diff', '--name-only', '--relative', `${base}...HEAD`])
	const touched = new Set([
		...lines(['diff', '--name-only', '--relative', 'HEAD']),
		...lines(['ls-files', '--others', '--exclude-standard']),
	])
	return [...touched]
}

function git(cwd: string, args: string[]): string {
	try {
		return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
	} catch (cause) {
		const stderr = (cause as { stderr?: string }).stderr?.trim()
		throw new TrussError(`git ${args.join(' ')} failed${stderr ? `: ${stderr}` : ''}`, { cause })
	}
}

/**
 * The sets and enabled workflows the lookup needs. A malformed entry is skipped here:
 * reporting it is `truss validate`'s job.
 */
function readSelectionFields(file: string) {
	const raw: unknown = JSON.parse(readFileSync(file, 'utf8'))
	const sets = new Map<string, { members: string[]; controller: string }>()
	const workflows: Array<{ id: string; bind: Record<string, string> }> = []
	if (!isRecord(raw)) return { sets, workflows }

	if (isRecord(raw.artifactSets)) {
		for (const [name, set] of Object.entries(raw.artifactSets)) {
			if (!isRecord(set)) continue
			const members = Array.isArray(set.members) ? set.members.filter((m) => typeof m === 'string') : []
			sets.set(name, { members, controller: typeof set.controller === 'string' ? set.controller : '' })
		}
	}
	if (Array.isArray(raw.workflows)) {
		for (const entry of raw.workflows) {
			const id = isRecord(entry) ? entry.id : entry
			if (typeof id !== 'string') continue
			const bind: Record<string, string> = {}
			if (isRecord(entry) && isRecord(entry.bind)) {
				for (const [from, to] of Object.entries(entry.bind)) if (typeof to === 'string') bind[from] = to
			}
			workflows.push({ id, bind })
		}
	}
	return { sets, workflows }
}
