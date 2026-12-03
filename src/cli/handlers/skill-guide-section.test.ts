import { describe, expect, it } from 'vitest'
import { BUNDLED_SKILL_GUIDES } from '../bundled-skill-guides'
import { guideContents, guideSection, WHOLE_GUIDE_MAX_CHARS } from './skill-guide-section'

const PREFIX = 'aster skills get demo'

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

  it('turns the bundled research track guide into a short read', () => {
    const track = BUNDLED_SKILL_GUIDES.find((guide) => guide.name === 'aster-research-track')
    const contents = guideContents(track?.markdown ?? '', 'aster skills get aster-research-track')
    expect(contents?.text.length).toBeLessThan(8_000)
    expect(contents?.text).toContain('aster research watch --job <slurm-job-id> --on exit')
    expect(contents?.text).toContain('--section Figures')
  })
})
