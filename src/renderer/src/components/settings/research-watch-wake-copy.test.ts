import { describe, expect, it } from 'vitest'
import { RESEARCH_WATCH_WAKE_MODES } from '../../../../shared/research/research-watch-wake-mode'
import {
  getResearchSettingsSearchEntries,
  getResearchWatchWakeSearchEntry
} from './research-settings-search'
import { getResearchWatchWakeOptions } from './research-watch-wake-copy'

describe('When jobs end setting copy', () => {
  it('offers every mode once, batch first', () => {
    const options = getResearchWatchWakeOptions()
    expect(options.map((option) => option.value)).toEqual([...RESEARCH_WATCH_WAKE_MODES])
    expect(options.map((option) => option.label)).toEqual([
      'Batch wake-ups',
      'Wake right away',
      'Only notify me'
    ])
  })

  it('says in one line what each mode does, with the batching limits filled in', () => {
    const [batch, immediate, notify] = getResearchWatchWakeOptions()
    expect(batch.hint).toContain('3 minutes')
    expect(batch.hint).toContain('at most 4 times an hour')
    expect(batch.hint).not.toContain('{{')
    expect(immediate.hint).toMatch(/right away|the moment it ends/)
    expect(notify.hint).toContain('never wakes an agent')
    for (const option of [batch, immediate, notify]) {
      expect(option.hint).not.toContain('\n')
    }
  })

  it('is found by search, in sentence case, in the Research pane', () => {
    const entry = getResearchWatchWakeSearchEntry()
    expect(entry.title).toBe('When jobs end')
    expect(entry.keywords).toEqual(expect.arrayContaining(['wake', 'notify', 'batch']))
    expect(getResearchSettingsSearchEntries().map((candidate) => candidate.title)).toContain(
      'When jobs end'
    )
  })
})
