import { describe, expect, it } from 'vitest'
import { SettingsUpdate } from '../rpc-contract/client-settings-params'
import {
  DEFAULT_RESEARCH_WATCH_WAKE_MODE,
  normalizeResearchWatchWakeMode,
  RESEARCH_WATCH_WAKE_MODES
} from './research-watch-wake-mode'

describe('research watch wake mode', () => {
  it('batches unless told otherwise', () => {
    expect(DEFAULT_RESEARCH_WATCH_WAKE_MODE).toBe('batch')
    expect(normalizeResearchWatchWakeMode(undefined)).toBe('batch')
    expect(normalizeResearchWatchWakeMode(null)).toBe('batch')
    expect(normalizeResearchWatchWakeMode('Batch')).toBe('batch')
    expect(normalizeResearchWatchWakeMode(42)).toBe('batch')
  })

  it.each(RESEARCH_WATCH_WAKE_MODES)('keeps %s', (mode) => {
    expect(normalizeResearchWatchWakeMode(mode)).toBe(mode)
  })

  it('travels in a settings.update push, normalized', () => {
    expect(SettingsUpdate.parse({ researchWatchWakeMode: 'notify' })).toEqual({
      researchWatchWakeMode: 'notify'
    })
    expect(SettingsUpdate.parse({ researchWatchWakeMode: 'sometimes' })).toEqual({
      researchWatchWakeMode: 'batch'
    })
    expect(SettingsUpdate.parse({})).toEqual({})
  })
})
