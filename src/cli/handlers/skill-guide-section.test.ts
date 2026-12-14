import { describe, expect, it } from 'vitest'
import { BUNDLED_SKILL_GUIDES } from '../bundled-skill-guides'
import { guideContents, guideSection, WHOLE_GUIDE_MAX_CHARS } from './skill-guide-section'

const PREFIX = 'aster skills get demo'
const RESEARCH_SKILLS: readonly string[] = [
  'aster-analysis',
  'aster-coding',
  'aster-core',
  'aster-debug',
  'aster-experiment-design',
  'aster-figures',
  'aster-rebuttal',
  'aster-research-adopt',
  'aster-research-loop',
  'aster-review',
  'aster-runs',
  'aster-writing'
]

function longGuide(): string {
  const filler = `${'x'.repeat(99)}\n`.repeat(Math.ceil(WHOLE_GUIDE_MAX_CHARS / 100))
  return [
    '---',
    'name: demo',
    '---',
    '',
    '# Demo',
    '',
    'Opening line.',
    '',
    '## Launch through `run exec`',
    '',
    filler,
    '## Token discipline',
    '',
    '- Wait with a watch.',
    '',
    "## Don't guess",
    '',
    'Short.'
  ].join('\n')
}

describe('guideContents', () => {
  it('prints a short guide whole', () => {
    expect(guideContents('# Small\n\n## One\n\nText.\n', PREFIX)).toBeNull()
  })

  it('lists each section of a long guide with its size and a runnable command', () => {
    const markdown = longGuide()
    const contents = guideContents(markdown, PREFIX)
    expect(contents?.sections.map((section) => section.command)).toEqual([
      `${PREFIX} --section "Launch through run exec"`,
      `${PREFIX} --section "Token discipline"`,
      `${PREFIX} --section "Don't guess"`
    ])
    expect(contents?.sections[0].chars).toBe(guideSection(markdown, 'Launch through')?.length)
    expect(contents?.text).toContain('name: demo')
    expect(contents?.text).toContain('Opening line.')
    expect(contents?.text).toContain(`The whole guide: ${PREFIX} --full`)
    expect(contents?.text).not.toContain('x'.repeat(99))
  })

  it('prints the token rules beside the contents', () => {
    expect(guideContents(longGuide(), PREFIX)?.text).toContain('- Wait with a watch.')
  })

  it('keeps every bundled research skill short enough to print whole', () => {
    const research = BUNDLED_SKILL_GUIDES.filter((guide) => RESEARCH_SKILLS.includes(guide.name))
    expect(research).toHaveLength(RESEARCH_SKILLS.length)
    for (const guide of research) {
      expect(guide.markdown.length, guide.name).toBeLessThanOrEqual(WHOLE_GUIDE_MAX_CHARS)
      expect(guideContents(guide.markdown, `aster skills get ${guide.name}`), guide.name).toBeNull()
    }
  })

  it('finds the waiting rule in the runs skill by section', () => {
    const runs = BUNDLED_SKILL_GUIDES.find((guide) => guide.name === 'aster-runs')
    const section = guideSection(runs?.markdown ?? '', 'Waiting for jobs')
    expect(section).toContain('aster research watch --run <exp>/<run> --on exit')
    expect(section).toContain('aster research wait --job')
  })
})
