import { getDefaultSettings } from '../../../../shared/constants'
import type { GlobalSettings } from '../../../../shared/global-settings-types'
import {
  DEFAULT_CLAUDE_TOKEN_SAVING,
  normalizeClaudeTokenSaving
} from '../../../../shared/claude-token-saving'
import {
  DEFAULT_RESEARCH_WATCH_WAKE_MODE,
  normalizeResearchWatchWakeMode
} from '../../../../shared/research/research-watch-wake-mode'
import { isResearchExperimentsShown } from '../../../../shared/research/research-experiments-shown'
import { isResearchWritingOutlineCheckOn } from '../../../../shared/research/research-writing-outline-check'
import { translate } from '@/i18n/i18n'
import {
  readChatPaperMode,
  chooseChatPaperMode,
  type ChatPaperMode
} from '@/features/research/research-chat-papers-mode'
import {
  readingLanguageIsDefault,
  restoreReadingLanguage,
  savedReadingLanguage,
  type ReadingLanguageId
} from '@/features/research/research-reading-language'
import { getClaudeTokenSavingCopy } from './claude-token-saving-copy'
import { getAgentGeneratedTabTitlesTitle } from './agent-generated-tab-title-copy'
import { getAgentStatusHooksTitle } from './agent-status-hooks-copy'
import { getAgentWorkspaceTrustTitle } from './agent-workspace-trust-copy'
import { getOptionalSkillsCopy } from './optional-skills-copy'
import {
  getModelByWorkSearchEntry,
  getResearchChatPapersSearchEntry,
  getResearchReadingLanguageSearchEntry,
  getResearchWatchWakeSearchEntry,
  getResearchWritingOutlineSearchEntry,
  getResearchExperimentsShownSearchEntry
} from './research-settings-search'

/** One thing a section's reset puts back, kept in Settings (the same on every window). */
type SettingsResetItem = {
  id: string
  label: string
  keys: readonly (keyof GlobalSettings)[]
  /** Overrides plain equality where the setting has more than one spelling of its default. */
  isDefault?: (settings: GlobalSettings, defaults: GlobalSettings) => boolean
  /** The patch that returns the keys to their defaults; plain defaults unless a key has none. */
  defaultPatch?: (defaults: GlobalSettings) => Partial<GlobalSettings>
}

/** One thing kept on this device rather than in Settings. */
type DeviceResetItem = {
  id: string
  label: string
  isDefault: () => boolean
  reset: () => void
  /** Notes the current value and returns what puts it back. */
  capture: () => () => void
}

function deviceItem<Saved>(spec: {
  id: string
  label: string
  isDefault: () => boolean
  save: () => Saved
  reset: () => void
  restore: (saved: Saved) => void
}): DeviceResetItem {
  return {
    id: spec.id,
    label: spec.label,
    isDefault: spec.isDefault,
    reset: spec.reset,
    capture: () => {
      const saved = spec.save()
      return () => spec.restore(saved)
    }
  }
}

type SectionResetItems = { settings: SettingsResetItem[]; device: DeviceResetItem[] }

export type SettingsSectionResetPlan = {
  /** The names of what differs from Aster's defaults, in the order the section shows them. */
  labels: string[]
  reset: () => Promise<void>
  /** Puts back exactly what was there before `reset`. */
  undo: () => Promise<void>
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) =>
    nested && typeof nested === 'object' && !Array.isArray(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => a.localeCompare(b)))
      : nested
  )
}

function keysAreDefault(
  keys: readonly (keyof GlobalSettings)[],
  settings: GlobalSettings,
  defaults: GlobalSettings
): boolean {
  return keys.every((key) => canonical(settings[key]) === canonical(defaults[key]))
}

function pick(
  keys: readonly (keyof GlobalSettings)[],
  source: GlobalSettings
): Partial<GlobalSettings> {
  return Object.fromEntries(
    keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]])
  )
}

function deviceReadingLanguage(): DeviceResetItem {
  return deviceItem<ReadingLanguageId | null>({
    id: 'reading-language',
    label: getResearchReadingLanguageSearchEntry().title,
    isDefault: readingLanguageIsDefault,
    save: savedReadingLanguage,
    reset: () => restoreReadingLanguage(null),
    restore: restoreReadingLanguage
  })
}

function deviceChatPaperMode(): DeviceResetItem {
  return deviceItem<ChatPaperMode>({
    id: 'chat-papers',
    label: getResearchChatPapersSearchEntry().title,
    isDefault: () => readChatPaperMode() === 'ask',
    save: readChatPaperMode,
    reset: () => chooseChatPaperMode('ask'),
    restore: chooseChatPaperMode
  })
}

/**
 * What each Settings section's "Reset to defaults" covers. Only choices about how Aster behaves:
 * the interface language and layout, the default agent, accounts and paths stay out, so a reset
 * never signs anyone out, moves a folder or changes the screen they are reading.
 */
function sectionResetItems(sectionId: string): SectionResetItems | null {
  switch (sectionId) {
    case 'research':
      return {
        settings: [
          {
            id: 'watch-wake',
            label: getResearchWatchWakeSearchEntry().title,
            keys: ['researchWatchWakeMode'],
            isDefault: (settings) =>
              normalizeResearchWatchWakeMode(settings.researchWatchWakeMode) ===
              DEFAULT_RESEARCH_WATCH_WAKE_MODE,
            defaultPatch: () => ({ researchWatchWakeMode: DEFAULT_RESEARCH_WATCH_WAKE_MODE })
          },
          {
            id: 'experiments-shown',
            label: getResearchExperimentsShownSearchEntry().title,
            keys: ['researchShowExperiments'],
            isDefault: (settings) => isResearchExperimentsShown(settings),
            defaultPatch: () => ({ researchShowExperiments: true })
          },
          {
            id: 'writing-outline',
            label: getResearchWritingOutlineSearchEntry().title,
            keys: ['researchWritingOutlineCheck'],
            isDefault: (settings) => !isResearchWritingOutlineCheckOn(settings),
            defaultPatch: () => ({ researchWritingOutlineCheck: false })
          },
          {
            id: 'model-by-work',
            label: getModelByWorkSearchEntry().title,
            keys: ['researchModelChains'],
            isDefault: (settings) => Object.keys(settings.researchModelChains ?? {}).length === 0,
            defaultPatch: () => ({ researchModelChains: {} })
          }
        ],
        device: [deviceReadingLanguage(), deviceChatPaperMode()]
      }
    case 'agents':
      return {
        settings: [
          {
            id: 'token-saving',
            label: getClaudeTokenSavingCopy().title,
            keys: ['claudeTokenSaving'],
            isDefault: (settings) =>
              canonical(normalizeClaudeTokenSaving(settings.claudeTokenSaving)) ===
              canonical(DEFAULT_CLAUDE_TOKEN_SAVING),
            defaultPatch: () => ({ claudeTokenSaving: { ...DEFAULT_CLAUDE_TOKEN_SAVING } })
          },
          {
            id: 'optional-skills',
            label: getOptionalSkillsCopy().title,
            keys: ['optionalAsterSkills'],
            isDefault: (settings) => (settings.optionalAsterSkills ?? []).length === 0,
            defaultPatch: () => ({ optionalAsterSkills: [] })
          },
          {
            id: 'prompt-cache-timer',
            label: translate(
              'auto.components.settings.AgentCacheTimerSection.a137f8854d',
              'Prompt cache timer'
            ),
            keys: ['promptCacheTimerEnabled', 'promptCacheTtlMs']
          },
          {
            id: 'status-hooks',
            label: getAgentStatusHooksTitle(),
            keys: ['agentStatusHooksEnabled']
          },
          {
            id: 'workspace-trust',
            label: getAgentWorkspaceTrustTitle(),
            keys: ['agentWorkspaceTrustEnabled']
          },
          {
            id: 'tab-titles',
            label: getAgentGeneratedTabTitlesTitle(),
            keys: ['tabAutoGenerateTitle']
          }
        ],
        device: []
      }
    case 'notifications':
      return {
        settings: [
          {
            id: 'notifications',
            label: translate('settings.resetDefaults.notifications', 'Notification choices'),
            keys: ['notifications']
          }
        ],
        device: []
      }
    default:
      return null
  }
}

/** Whether Settings offers a reset for this section at all. */
export function sectionHasDefaults(sectionId: string): boolean {
  return sectionResetItems(sectionId) !== null
}

/**
 * What resetting a section would change right now, or null when every value in it is already
 * Aster's default. `write` saves a settings patch; device preferences are put back directly.
 */
export function planSectionReset(
  sectionId: string,
  settings: GlobalSettings,
  write: (patch: Partial<GlobalSettings>) => void | Promise<void>,
  defaults: GlobalSettings = getDefaultSettings('~')
): SettingsSectionResetPlan | null {
  const items = sectionResetItems(sectionId)
  if (!items) {
    return null
  }
  const changedSettings = items.settings.filter(
    (item) =>
      !(item.isDefault?.(settings, defaults) ?? keysAreDefault(item.keys, settings, defaults))
  )
  const changedDevice = items.device.filter((item) => !item.isDefault())
  if (changedSettings.length === 0 && changedDevice.length === 0) {
    return null
  }
  const resetPatch = Object.assign(
    {},
    ...changedSettings.map((item) => item.defaultPatch?.(defaults) ?? pick(item.keys, defaults))
  )
  const undoPatch = Object.assign({}, ...changedSettings.map((item) => pick(item.keys, settings)))
  const undoDevice = changedDevice.map((item) => item.capture())
  return {
    labels: [...changedSettings, ...changedDevice].map((item) => item.label),
    reset: async () => {
      for (const item of changedDevice) {
        item.reset()
      }
      if (changedSettings.length > 0) {
        await write(resetPatch)
      }
    },
    undo: async () => {
      for (const restore of undoDevice) {
        restore()
      }
      if (changedSettings.length > 0) {
        await write(undoPatch)
      }
    }
  }
}
