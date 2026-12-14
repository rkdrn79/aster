import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  GATES,
  problems,
  routedReferences,
  scoreReferences
} from './run-reference-trigger-evals.mjs'
import { loadFixtures } from './skill-trigger-evals.mjs'

const projectDir = path.resolve(import.meta.dirname, '..', '..')
const ROUTING = [
  { skill: 'aster-demo', reference: 'plots', triggers: { prompt: ['scatter plot', '산점도'] } },
  { skill: 'aster-demo', reference: 'tables', triggers: { prompt: ['heat table'] } },
  { skill: 'aster-demo', hint: 'skill level', triggers: { prompt: ['figure'] } }
]
const cases = (...prompts) => prompts.map((prompt) => ({ prompt, split: 'train' }))

describe('reference trigger evals', () => {
  it('routes a prompt to the references whose keywords it contains', () => {
    expect([...routedReferences('Make a Scatter Plot', ROUTING, 'aster-demo')]).toEqual(['plots'])
    expect([...routedReferences('산점도 그려줘', ROUTING, 'aster-demo')]).toEqual(['plots'])
    expect(routedReferences('Make a figure', ROUTING, 'aster-demo').size).toBe(0)
    expect(routedReferences('Make a scatter plot', ROUTING, 'aster-other').size).toBe(0)
  })

  it('counts misses and false injections, and gates recall and injection', () => {
    const fixture = {
      skill: 'aster-demo',
      references: {
        plots: {
          shouldTrigger: cases('scatter plot of x', '산점도', 'draw dots'),
          nearMiss: cases('a heat table', 'write a paragraph', 'scatter plot of y')
        }
      }
    }
    const [row] = scoreReferences(fixture, ROUTING)
    expect(row.misses).toEqual(['draw dots'])
    expect(row.falseInjections).toEqual(['scatter plot of y'])
    expect(problems([row])).toHaveLength(2)
    expect(GATES.minPerKind).toBe(3)
  })

  it('holds for every reference of the committed fixtures and routing table', async () => {
    const routing = JSON.parse(
      await readFile(path.join(projectDir, 'resources', 'skills', 'routing.json'), 'utf8')
    )
    for (const fixture of (await loadFixtures(projectDir)).filter((item) => item.references)) {
      expect(problems(scoreReferences(fixture, routing)), fixture.skill).toEqual([])
    }
  })
})
