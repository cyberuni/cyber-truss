import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validateDeclaration } from './declaration.js'
import { createTestRepo } from './test-repo.js'

let repo: ReturnType<typeof createTestRepo>

beforeEach(() => {
	repo = createTestRepo('examples')
})

afterEach(() => repo.cleanup())

/** The declaration the golden-corpus example page shows, read from the file the page embeds. */
const goldenCorpus = JSON.parse(
	readFileSync(new URL('./fixtures/golden-corpus.declaration.json', import.meta.url), 'utf8'),
) as Record<string, unknown>

describe('examples: golden eval corpus', () => {
	it('is an ordinary declaration: it validates with no problems', () => {
		repo.installPlugin('cyber-agentkit', {
			'truss/workflows/eval-workflow.json': { schemaVersion: 1, reads: ['corpus', 'skill'], owns: [], outputs: [] },
			'truss/controllers/eval-controller.json': { schemaVersion: 1, holds: 'corpus', command: 'eval' },
			'truss/controllers/skill-controller.json': { schemaVersion: 1, holds: 'skill', skill: 'skill-controller' },
		})
		repo.declare(goldenCorpus)
		repo.sync()

		expect(validateDeclaration(repo.root)?.problems).toEqual([])
	})

	it('declares the corpus as a pinned data set held by a controller, connected to the skill it grades', () => {
		const sets = goldenCorpus.artifactSets as Record<string, Record<string, unknown>>

		expect(sets['golden-corpus']).toMatchObject({
			members: [expect.stringMatching(/\.jsonl$/)],
			controller: expect.any(String),
			pin: expect.any(Object),
		})
		expect(goldenCorpus.connections).toEqual([expect.objectContaining({ between: ['golden-corpus', 'skill'] })])
	})
})
