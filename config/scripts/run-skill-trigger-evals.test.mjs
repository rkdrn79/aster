import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { RESEARCH_GUIDE_SOURCES } from './generate-bundled-skill-guides.mjs'
import { parseArguments, runEvals } from './run-skill-trigger-evals.mjs'
import {
  evaluateReferenceRouting,
  summarizeReferenceRouting
} from './skill-reference-router-eval.mjs'
import {
  buildSelectionPrompt,
  fixtureCases,
  loadFixtures,
  parseSelection,
  routedSkills
} from './skill-trigger-evals.mjs'

const projectDir = path.resolve(import.meta.dirname, '..', '..')
const temporaryDirectories = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true }))
  )
})

describe('skill trigger evals', () => {
  it('keeps 8-12 should-trigger and near-miss prompts per skill, split for tuning and checking', async () => {
    const fixtures = await loadFixtures(projectDir)
    expect(fixtures.map((fixture) => fixture.skill)).toHaveLength(
      Object.keys(RESEARCH_GUIDE_SOURCES).length
    )
    for (const fixture of fixtures) {
      for (const list of [fixture.shouldTrigger, fixture.nearMiss]) {
        expect(list.length, fixture.skill).toBeGreaterThanOrEqual(8)
        expect(list.length, fixture.skill).toBeLessThanOrEqual(12)
        const train = list.filter((entry) => entry.split === 'train').length
        expect(train / list.length, fixture.skill).toBeGreaterThanOrEqual(0.5)
        expect(train / list.length, fixture.skill).toBeLessThanOrEqual(0.7)
      }
    }
  })

  it('scores the routing keywords offline without calling a model', async () => {
    const results = await runEvals(parseArguments([]), projectDir)
    for (const result of results.filter((entry) => entry.invocation === 'model')) {
      expect(result.falsePositives, result.skill).toEqual([])
      expect(result.hits / result.positives, result.skill).toBeGreaterThanOrEqual(0.7)
    }
    const train = await runEvals(
      parseArguments(['--split', 'train', '--skill', 'aster-figures']),
      projectDir
    )
    expect(train).toHaveLength(1)
    expect(train[0].positives + train[0].negatives).toBeLessThan(
      fixtureCases(
        (await loadFixtures(projectDir)).find((fixture) => fixture.skill === 'aster-figures')
      ).length
    )
  })

  it('matches Korean keywords and ignores user-invoked skills', () => {
    const routing = JSON.parse(
      '[{"skill":"aster-writing","hint":"aster-writing","triggers":{"prompt":["초록"]}}]'
    )
    expect([...routedSkills('논문 초록 다시 써줘', routing)]).toEqual(['aster-writing'])
    expect(routedSkills('write a for loop', routing).size).toBe(0)
  })

  it('refuses to call a model without --command and --confirm', async () => {
    await expect(runEvals(parseArguments(['--mode', 'model']), projectDir)).rejects.toThrow(
      '--command and --confirm'
    )
    expect(() => parseArguments(['--mode', 'both'])).toThrow('--mode')
    expect(() => parseArguments(['--split', 'half'])).toThrow('--split')
    expect(() => parseArguments(['--unknown'])).toThrow('Unknown option')
  })

  it('lists only model-invocable skills for a model and reads its JSON answer', () => {
    const prompt = buildSelectionPrompt(
      [{ name: 'aster-figures', description: 'Use when drawing.' }],
      'draw it'
    )
    expect(prompt).toContain('- aster-figures: Use when drawing.')
    expect(prompt).toContain('"draw it"')
    expect([...parseSelection('sure {"skills": ["aster-figures"]} done')]).toEqual([
      'aster-figures'
    ])
    expect(parseSelection('no json')).toBeNull()
  })

  it.skipIf(process.platform === 'win32')(
    'pipes the selection prompt to --command in model mode (a stub, not a real model)',
    async () => {
      const directory = await mkdtemp(path.join(tmpdir(), 'aster-eval-stub-'))
      temporaryDirectories.push(directory)
      const captured = path.join(directory, 'prompt.txt')
      const command = `cat > "${captured}"; echo '{"skills":["aster-figures"]}'`
      const [result] = await runEvals(
        parseArguments([
          '--mode',
          'model',
          '--confirm',
          '--command',
          command,
          '--skill',
          'aster-figures'
        ]),
        projectDir
      )
      expect(result.hits).toBe(result.positives)
      expect(result.falsePositives).toHaveLength(result.negatives)
      const sent = await readFile(captured, 'utf8')
      expect(sent).toContain('- aster-core:')
      expect(sent).not.toContain('- aster-research-loop:')
      expect(sent).not.toContain('- aster-research-adopt:')
    }
  )

  it('scores reference fixtures with the hook runtime router: actions, prompts and near misses', async () => {
    const routing = JSON.parse(
      await readFile(
        path.join(projectDir, 'src', 'cli', 'agent-hooks', '__fixtures__', 'routing.fixture.json'),
        'utf8'
      )
    )
    const fixtures = [
      {
        file: 'placeholder',
        skill: 'aster-writing',
        reference: 'intro',
        actions: [{ tool: 'Edit', path: 'paper/sections/01-intro.tex' }],
        shouldTrigger: [
          { prompt: '인트로 다시 써줘', split: 'train' },
          { prompt: 'Rewrite the introduction so the gap comes first', split: 'train' },
          { prompt: 'tighten the intro paragraph', split: 'validation' }
        ],
        nearMiss: [
          { prompt: 'Introduce me to the new teammate', split: 'train' },
          { prompt: 'thanks, the intro is done', split: 'train' },
          { prompt: 'what is an intro?', split: 'validation' }
        ]
      },
      {
        file: 'placeholder',
        skill: 'aster-figures',
        reference: 'pipeline',
        actions: [{ tool: 'Bash', command: 'aster research figures refs --kind diagram/pipeline' }],
        shouldTrigger: [{ prompt: '파이프라인 그림 그려줘', split: 'train' }],
        nearMiss: [{ prompt: 'set up the CI pipeline', split: 'train' }]
      }
    ]
    const evaluation = await evaluateReferenceRouting(projectDir, fixtures, routing)
    const summary = summarizeReferenceRouting(evaluation)
    expect(summary.actionRecall).toBe(1)
    expect(summary.smallTalkStandDown).toBe(1)
    expect(summary.promptRecall).toBe(1)
    expect(summary.falseBodyRate).toBeLessThanOrEqual(0.25)
    const intro = evaluation.results.find((result) => result.key === 'aster-writing#intro')
    expect(intro.prompts.bodies).toBeGreaterThanOrEqual(2)
  })
})
