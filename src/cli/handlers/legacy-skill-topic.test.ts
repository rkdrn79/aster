import { describe, expect, it } from 'vitest'
import { LEGACY_GUIDE_TOPICS } from '../bundled-legacy-skill-topics'
import { BUNDLED_SKILL_GUIDES } from '../bundled-skill-guides'
import { answerLegacyTopic } from './legacy-skill-topic'

const track = LEGACY_GUIDE_TOPICS.find((topic) => topic.name === 'aster-research-track')
if (!track) {
  throw new Error('aster-research-track must stay a legacy topic')
}

describe('retired aster-research-track topic', () => {
  it('answers every old section from the skill or reference that now holds it', () => {
    for (const entry of track.sections) {
      const answer = answerLegacyTopic(track, BUNDLED_SKILL_GUIDES, entry.heading)
      expect(answer.markdown.length, entry.heading).toBeGreaterThan(200)
      expect(answer.target?.guide, entry.heading).toBe(entry.guide)
    }
  })

  it.each([
    ['Figures', 'aster-figures', undefined],
    ['Rebuttal', 'aster-rebuttal', undefined],
    ['Writing', 'aster-writing', undefined],
    ['Experiment design', 'aster-experiment-design', undefined],
    ['figures', 'aster-figures', undefined],
    ['Data figures', 'aster-figures', 'data-figures'],
    ['Quality checks and proposals', 'aster-core', 'quality-and-proposals'],
    ['Token discipline', 'aster-core', 'token-discipline'],
    ['Launch every run through `run exec`', 'aster-runs', 'launch-with-run-exec'],
    ['When a Run ends', 'aster-runs', 'when-a-run-ends'],
    ['Every number in the paper gets a claim', 'aster-core', undefined]
  ])('maps --section %s to %s', (heading, guide, reference) => {
    const answer = answerLegacyTopic(track, BUNDLED_SKILL_GUIDES, heading)
    expect(answer.target?.guide).toBe(guide)
    expect(answer.target?.reference).toBe(reference)
    expect(answer.markdown).toContain(`was split; this is \`aster skills get ${guide}`)
  })

  it('prints the figures skill whole, so its reference list reaches an old prompt', () => {
    const answer = answerLegacyTopic(track, BUNDLED_SKILL_GUIDES, 'Figures')
    expect(answer.markdown).toContain('references/data-figures.md')
  })

  it('lists the replacement skills and every old heading without a section', () => {
    const answer = answerLegacyTopic(track, BUNDLED_SKILL_GUIDES, null)
    expect(answer.target).toBeNull()
    for (const name of track.replacedBy) {
      expect(answer.markdown).toContain(`aster skills get ${name}`)
    }
    expect(answer.markdown).toContain('Perspective scenes')
  })

  it('rejects an unknown section with the map of old headings', () => {
    expect(() => answerLegacyTopic(track, BUNDLED_SKILL_GUIDES, 'Nope')).toThrow(
      /No section "Nope"[\s\S]*Perspective scenes/
    )
  })
})
