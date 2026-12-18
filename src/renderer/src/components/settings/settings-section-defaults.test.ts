import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDefaultSettings } from '../../../../shared/constants'
import { DEFAULT_CLAUDE_TOKEN_SAVING } from '../../../../shared/claude-token-saving'
import type { GlobalSettings } from '../../../../shared/global-settings-types'
import { planSectionReset, sectionHasDefaults } from './settings-section-defaults'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key)
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  })
})

const defaults = getDefaultSettings('~')

function settingsWith(overrides: Partial<GlobalSettings>): GlobalSettings {
  return { ...defaults, ...overrides }
}

describe('sections with a reset', () => {
  it('offers one for Research, Agents and Notifications only', () => {
    expect(['research', 'agents', 'notifications'].every(sectionHasDefaults)).toBe(true)
    expect(['general', 'appearance', 'accounts', 'ssh', 'chat'].some(sectionHasDefaults)).toBe(
      false
    )
  })

  it('has nothing to offer while every value is the default', () => {
    for (const id of ['research', 'agents', 'notifications']) {
      expect(planSectionReset(id, defaults, vi.fn(), defaults)).toBeNull()
    }
  })

  it('treats the spellings of a default as the default (absent watch mode, empty chains, normalized tokens)', () => {
    const settings = settingsWith({
      researchWatchWakeMode: 'batch',
      researchModelChains: {},
      claudeTokenSaving: undefined,
      optionalAsterSkills: []
    })
    expect(planSectionReset('research', settings, vi.fn(), defaults)).toBeNull()
    expect(planSectionReset('agents', settings, vi.fn(), defaults)).toBeNull()
  })
})

describe('Research', () => {
  it('names what differs and restores each setting to its default, then undoes it', async () => {
    const write = vi.fn()
    const chains = { analysis: { claude: [{ model: 'opus' }] } }
    const settings = settingsWith({
      researchWatchWakeMode: 'immediate',
      researchModelChains: chains
    })
    const plan = planSectionReset('research', settings, write, defaults)
    expect(plan?.labels).toEqual(['When jobs end', 'Model by work'])
    await plan?.reset()
    expect(write).toHaveBeenLastCalledWith({
      researchWatchWakeMode: 'batch',
      researchModelChains: {}
    })
    await plan?.undo()
    expect(write).toHaveBeenLastCalledWith({
      researchWatchWakeMode: 'immediate',
      researchModelChains: chains
    })
  })

  it('lists the outline check only when it is on, and turns it off again', async () => {
    const write = vi.fn()
    const off = settingsWith({ researchWritingOutlineCheck: false })
    expect(planSectionReset('research', off, vi.fn(), defaults)).toBeNull()
    const settings = settingsWith({ researchWritingOutlineCheck: true })
    const plan = planSectionReset('research', settings, write, defaults)
    expect(plan?.labels).toEqual(['Check the outline with me before drafting'])
    await plan?.reset()
    expect(write).toHaveBeenLastCalledWith({ researchWritingOutlineCheck: false })
    await plan?.undo()
    expect(write).toHaveBeenLastCalledWith({ researchWritingOutlineCheck: true })
  })

  it('also resets the choices kept on this device, and puts them back on undo', async () => {
    store.set('aster.library.chatPapers.mode', 'auto')
    store.set('aster.library.readingLanguage', 'ja')
    const write = vi.fn()
    const plan = planSectionReset('research', defaults, write, defaults)
    expect(plan?.labels).toHaveLength(2)
    await plan?.reset()
    expect(store.get('aster.library.chatPapers.mode')).toBe('ask')
    expect(store.has('aster.library.readingLanguage')).toBe(false)
    expect(write).not.toHaveBeenCalled()
    await plan?.undo()
    expect(store.get('aster.library.chatPapers.mode')).toBe('auto')
    expect(store.get('aster.library.readingLanguage')).toBe('ja')
  })

  it('never touches the layout, the default agent or the interface language', async () => {
    const write = vi.fn()
    const settings = settingsWith({
      researchUiEnabled: false,
      defaultTuiAgent: 'codex',
      uiLanguage: 'ko',
      researchWatchWakeMode: 'notify'
    })
    await planSectionReset('research', settings, write, defaults)?.reset()
    const patch = write.mock.calls[0]?.[0] ?? {}
    expect(Object.keys(patch).sort()).toEqual(['researchWatchWakeMode'])
  })
})

describe('Agents', () => {
  it('lists only the agent settings that moved and resets those', async () => {
    const write = vi.fn()
    const settings = settingsWith({
      claudeTokenSaving: { ...DEFAULT_CLAUDE_TOKEN_SAVING, autoCompactWindow: '500k' },
      promptCacheTimerEnabled: true,
      agentWorkspaceTrustEnabled: false
    })
    const plan = planSectionReset('agents', settings, write, defaults)
    expect(plan?.labels).toEqual([
      'Token saving',
      'Prompt cache timer',
      'Trust the folder when Aster starts an agent'
    ])
    await plan?.reset()
    expect(write).toHaveBeenLastCalledWith({
      claudeTokenSaving: DEFAULT_CLAUDE_TOKEN_SAVING,
      promptCacheTimerEnabled: false,
      promptCacheTtlMs: 300_000,
      agentWorkspaceTrustEnabled: true
    })
    await plan?.undo()
    expect(write).toHaveBeenLastCalledWith({
      claudeTokenSaving: { ...DEFAULT_CLAUDE_TOKEN_SAVING, autoCompactWindow: '500k' },
      promptCacheTimerEnabled: true,
      promptCacheTtlMs: 300_000,
      agentWorkspaceTrustEnabled: false
    })
  })
})

describe('Notifications', () => {
  it('restores the whole notification block, including a changed volume', async () => {
    const write = vi.fn()
    const settings = settingsWith({
      notifications: { ...defaults.notifications, customSoundVolume: 40, terminalBell: true }
    })
    const plan = planSectionReset('notifications', settings, write, defaults)
    expect(plan).not.toBeNull()
    await plan?.reset()
    expect(write).toHaveBeenLastCalledWith({ notifications: defaults.notifications })
  })
})
