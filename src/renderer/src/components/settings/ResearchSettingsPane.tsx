import { useEffect, useMemo, useState } from 'react'
import { Cpu, Server } from 'lucide-react'
import type { GlobalSettings } from '../../../../shared/global-settings-types'
import { buildDefaultAgentSettingsUpdate } from '../../../../shared/default-agent-settings'
import { isTuiAgentEnabled } from '../../../../shared/tui-agent-selection'
import { getAgentCatalog } from '@/lib/agent-catalog'
import { useDetectedAgents } from '@/hooks/useDetectedAgents'
import { getIntlLocale, translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { getResearchUiSearchEntry, ResearchUiSetting } from '@/features/research/ResearchUiSetting'
import { useConferenceDeadlines } from '@/features/research/conference-deadlines-store'
import { useConferenceTrackingActions } from '@/features/research/use-conference-tracking-actions'
import { ResearchDeadlineZonePicker } from '@/features/research/research-deadline-zone-picker'
import {
  READING_LANGUAGES,
  useReadingLanguage
} from '@/features/research/research-reading-language'
import { openResearchHome } from '@/features/research/research-navigation'
import {
  CHAT_PAPER_MODES,
  chooseChatPaperMode,
  useChatPaperMode
} from '@/features/research/research-chat-papers-mode'
import { Button } from '../ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { AgentDefaultSetting } from './AgentDefaultSetting'
import {
  ResearchFigureAgentSetting,
  ResearchFigureReferencesSetting
} from './ResearchFigureAgentSettings'
import { ModelByWorkSettings } from './ModelByWorkSettings'
import { ResearchMirrorsSetting } from './ResearchMirrorsSetting'
import { SearchableSetting } from './SearchableSetting'
import { SettingsRow } from './SettingsFormControls'
import { SettingsSectionStack } from './SettingsSectionStack'
import { matchesSettingsSearch, type SettingsSearchEntry } from './settings-search'
import {
  getModelByWorkSearchEntry,
  getModelByWorkSubagentSearchEntry,
  getResearchChatPapersSearchEntry,
  getResearchComputeSearchEntry,
  getResearchDeadlineZoneSearchEntry,
  getResearchDefaultAgentSearchEntry,
  getResearchFigureAgentSearchEntry,
  getResearchFigureReferencesSearchEntry,
  getResearchMirrorsSearchEntry,
  getResearchReadingLanguageSearchEntry,
  getResearchWatchWakeSearchEntry,
  getResearchWritingOutlineSearchEntry,
  getResearchExperimentsShownSearchEntry
} from './research-settings-search'
import { ResearchWritingOutlineSetting } from './ResearchWritingOutlineSetting'
import { ResearchExperimentsShownSetting } from './ResearchExperimentsShownSetting'
import { getResearchWatchWakeOptions } from './research-watch-wake-copy'
import { normalizeResearchWatchWakeMode } from '../../../../shared/research/research-watch-wake-mode'

const LOCAL_DETECTION_TARGET = { kind: 'local' } as const

type ResearchSettingsPaneProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
  onOpenSshHosts: () => void
}

export function ResearchSettingsPane({
  settings,
  updateSettings,
  onOpenSshHosts
}: ResearchSettingsPaneProps): React.JSX.Element {
  const query = useAppStore((state) => state.settingsSearchQuery)
  // Why: drop non-matching rows here so the stack does not draw separators around empty slots.
  const shown = (entry: SettingsSearchEntry): boolean => matchesSettingsSearch(query, entry)
  return (
    <SettingsSectionStack
      spacing="section"
      sections={[
        shown(getResearchUiSearchEntry()) ? <ResearchUiSetting key="layout" /> : null,
        shown(getResearchExperimentsShownSearchEntry()) ? (
          <ResearchExperimentsShownSetting
            key="experiments-shown"
            settings={settings}
            updateSettings={updateSettings}
          />
        ) : null,
        shown(getResearchDefaultAgentSearchEntry()) ? (
          <ResearchDefaultAgentSetting
            key="agent"
            settings={settings}
            updateSettings={updateSettings}
          />
        ) : null,
        shown(getModelByWorkSearchEntry()) || shown(getModelByWorkSubagentSearchEntry()) ? (
          <ModelByWorkSettings
            key="model-by-work"
            settings={settings}
            updateSettings={updateSettings}
          />
        ) : null,
        shown(getResearchDeadlineZoneSearchEntry()) ? (
          <ResearchDeadlineZoneSetting key="deadlines" />
        ) : null,
        shown(getResearchReadingLanguageSearchEntry()) ? (
          <ResearchReadingLanguageSetting key="library" />
        ) : null,
        shown(getResearchChatPapersSearchEntry()) ? (
          <ResearchChatPapersSetting key="papers" />
        ) : null,
        shown(getResearchFigureAgentSearchEntry()) ? (
          <ResearchFigureAgentSetting key="figure-agent" />
        ) : null,
        shown(getResearchFigureReferencesSearchEntry()) ? (
          <ResearchFigureReferencesSetting key="figure-references" />
        ) : null,
        shown(getResearchWritingOutlineSearchEntry()) ? (
          <ResearchWritingOutlineSetting
            key="writing-outline"
            settings={settings}
            updateSettings={updateSettings}
          />
        ) : null,
        shown(getResearchWatchWakeSearchEntry()) ? (
          <ResearchWatchWakeSetting
            key="watch-wake"
            settings={settings}
            updateSettings={updateSettings}
          />
        ) : null,
        shown(getResearchComputeSearchEntry()) ? (
          <ResearchComputeSetting key="compute" onOpenSshHosts={onOpenSshHosts} />
        ) : null,
        shown(getResearchMirrorsSearchEntry()) ? <ResearchMirrorsSetting key="mirrors" /> : null
      ]}
    />
  )
}

function ResearchDefaultAgentSetting({
  settings,
  updateSettings
}: Omit<ResearchSettingsPaneProps, 'onOpenSshHosts'>): React.JSX.Element {
  const entry = getResearchDefaultAgentSearchEntry()
  const { detectedIds: detected } = useDetectedAgents(LOCAL_DETECTION_TARGET)
  const detectedIds = useMemo(() => (detected ? new Set(detected) : null), [detected])
  const catalog = getAgentCatalog()
  const enabledDetectedAgents = catalog.filter(
    (agent) =>
      detectedIds?.has(agent.id) === true && isTuiAgentEnabled(agent.id, settings.disabledTuiAgents)
  )
  return (
    <SearchableSetting {...entry} id={entry.targetSectionId}>
      <AgentDefaultSetting
        defaultAgent={settings.defaultTuiAgent}
        detectedIds={detectedIds}
        enabledDetectedAgents={enabledDetectedAgents}
        catalog={catalog}
        description={entry.description ?? ''}
        onSetDefault={(agent) => void updateSettings(buildDefaultAgentSettingsUpdate(agent))}
      />
    </SearchableSetting>
  )
}

function ResearchDeadlineZoneSetting(): React.JSX.Element {
  const entry = getResearchDeadlineZoneSearchEntry()
  const tracking = useConferenceDeadlines((state) => state.tracking)
  const actions = useConferenceTrackingActions()
  // Why: the offset label only needs to be right when the pane opens, not tick every minute.
  const [now] = useState(Date.now)
  useEffect(() => {
    void useConferenceDeadlines.getState().load()
  }, [])
  return (
    <SearchableSetting {...entry} id={entry.targetSectionId}>
      <SettingsRow
        label={entry.title}
        description={entry.description}
        control={
          <ResearchDeadlineZonePicker
            value={tracking?.displayTimeZone ?? null}
            now={now}
            locale={getIntlLocale()}
            disabled={!tracking || actions.saving}
            onChange={actions.setDisplayTimeZone}
          />
        }
      />
    </SearchableSetting>
  )
}

function ResearchReadingLanguageSetting(): React.JSX.Element {
  const entry = getResearchReadingLanguageSearchEntry()
  const [language, setLanguage] = useReadingLanguage()
  const choose = (value: string): void => {
    const next = READING_LANGUAGES.find((option) => option.id === value)
    if (next) {
      setLanguage(next.id)
    }
  }
  return (
    <SearchableSetting {...entry} id={entry.targetSectionId}>
      <SettingsRow
        label={entry.title}
        description={entry.description}
        control={
          <Select value={language} onValueChange={choose}>
            <SelectTrigger className="w-[180px]" aria-label={entry.title}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {READING_LANGUAGES.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
    </SearchableSetting>
  )
}

function ResearchChatPapersSetting(): React.JSX.Element {
  const entry = getResearchChatPapersSearchEntry()
  const mode = useChatPaperMode()
  return (
    <SearchableSetting {...entry} id={entry.targetSectionId}>
      <SettingsRow
        label={entry.title}
        description={entry.description}
        control={
          <Select
            value={mode}
            onValueChange={(value) => {
              const next = CHAT_PAPER_MODES.find((option) => option.id === value)
              if (next) {
                chooseChatPaperMode(next.id)
              }
            }}
          >
            <SelectTrigger className="w-[180px]" aria-label={entry.title}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CHAT_PAPER_MODES.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
    </SearchableSetting>
  )
}

function ResearchWatchWakeSetting({
  settings,
  updateSettings
}: Omit<ResearchSettingsPaneProps, 'onOpenSshHosts'>): React.JSX.Element {
  const entry = getResearchWatchWakeSearchEntry()
  const options = getResearchWatchWakeOptions()
  const mode = normalizeResearchWatchWakeMode(settings.researchWatchWakeMode)
  const selected = options.find((option) => option.value === mode) ?? options[0]
  return (
    <SearchableSetting {...entry} id={entry.targetSectionId}>
      <SettingsRow
        label={entry.title}
        description={
          <>
            {entry.description}
            {/* The chosen mode, in one line, so the menu stays three short words. */}
            <span className="mt-1 block" data-testid="research-watch-wake-hint">
              {selected.hint}
            </span>
          </>
        }
        control={
          <Select
            value={mode}
            onValueChange={(value) => {
              const next = options.find((option) => option.value === value)
              if (next) {
                void updateSettings({ researchWatchWakeMode: next.value })
              }
            }}
          >
            <SelectTrigger className="w-[180px]" aria-label={entry.title}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
    </SearchableSetting>
  )
}

function ResearchComputeSetting({
  onOpenSshHosts
}: Pick<ResearchSettingsPaneProps, 'onOpenSshHosts'>): React.JSX.Element {
  const entry = getResearchComputeSearchEntry()
  return (
    <SearchableSetting {...entry} id={entry.targetSectionId}>
      <SettingsRow
        label={entry.title}
        description={entry.description}
        control={
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onOpenSshHosts}>
              <Server aria-hidden />
              {translate('research.settings.manageSshHosts', 'SSH hosts')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => openResearchHome('research-compute')}
            >
              <Cpu aria-hidden />
              {translate('research.settings.openCompute', 'Open Compute')}
            </Button>
          </div>
        }
      />
    </SearchableSetting>
  )
}
