import type React from 'react'
import type { GlobalSettings } from '../../../../shared/global-settings-types'
import {
  CLAUDE_AGENT_HOOK_FAMILIES,
  normalizeClaudeTokenSaving,
  type ClaudeTokenSavingSettings
} from '../../../../shared/claude-token-saving'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import {
  getClaudeTokenSavingCopy,
  getClaudeTokenSavingSearchKeywords
} from './claude-token-saving-copy'
import { SearchableSetting } from './SearchableSetting'
import { SettingsRow, SettingsSubsectionHeader, SettingsSwitchRow } from './SettingsFormControls'

type ClaudeTokenSavingSectionProps = {
  settings: Pick<GlobalSettings, 'claudeTokenSaving'>
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
}

function TokenSavingSelect<T extends string>({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}): React.JSX.Element {
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const option = options.find((entry) => entry.value === next)
        if (option) {
          onChange(option.value)
        }
      }}
    >
      <SelectTrigger size="sm" className="min-w-[140px]" aria-label={label}>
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
  )
}

/** Claude launch env Aster sets on every host; see shared/claude-token-saving. */
export function ClaudeTokenSavingSection({
  settings,
  updateSettings
}: ClaudeTokenSavingSectionProps): React.JSX.Element {
  const copy = getClaudeTokenSavingCopy()
  const current = normalizeClaudeTokenSaving(settings.claudeTokenSaving)
  const update = (patch: Partial<ClaudeTokenSavingSettings>): void => {
    // Normalized, so the switch older servers read follows the Long chats choice.
    void updateSettings({ claudeTokenSaving: normalizeClaudeTokenSaving({ ...current, ...patch }) })
  }
  return (
    <section className="space-y-2">
      <SettingsSubsectionHeader title={copy.title} description={copy.description} />
      <SearchableSetting
        title={copy.title}
        description={copy.description}
        keywords={getClaudeTokenSavingSearchKeywords()}
        className="divide-y divide-border/40"
      >
        <SettingsRow
          label={copy.autoCompactTitle}
          description={copy.autoCompactDescription}
          control={
            <TokenSavingSelect
              label={copy.autoCompactTitle}
              value={current.autoCompactWindow}
              onChange={(autoCompactWindow) => update({ autoCompactWindow })}
              options={[
                { value: 'off', label: copy.off },
                { value: '200k', label: copy.tokens200k },
                { value: '300k', label: copy.tokens300k },
                { value: '500k', label: copy.tokens500k }
              ]}
            />
          }
        />
        <SettingsRow
          label={copy.subagentModelTitle}
          description={copy.subagentModelDescription}
          control={
            <TokenSavingSelect
              label={copy.subagentModelTitle}
              value={current.subagentModel}
              onChange={(subagentModel) => update({ subagentModel })}
              options={[
                { value: 'same', label: copy.sameAsMain },
                { value: 'sonnet', label: copy.sonnet },
                { value: 'haiku', label: copy.haiku }
              ]}
            />
          }
        />
        <SettingsRow
          label={copy.outputCapTitle}
          description={copy.outputCapDescription}
          control={
            <TokenSavingSelect
              label={copy.outputCapTitle}
              value={current.commandOutputCap}
              onChange={(commandOutputCap) => update({ commandOutputCap })}
              options={[
                { value: 'default', label: copy.claudeDefault },
                { value: '15k', label: copy.outputCap15k }
              ]}
            />
          }
        />
        <SettingsSwitchRow
          label={copy.pollGuardTitle}
          description={copy.pollGuardDescription}
          checked={current.blockJobPolling}
          onChange={() => update({ blockJobPolling: !current.blockJobPolling })}
        />
        {CLAUDE_AGENT_HOOK_FAMILIES.map((family) => (
          <SettingsSwitchRow
            key={family}
            label={copy.agentHooks[family].title}
            description={copy.agentHooks[family].description}
            checked={current.agentHooks[family]}
            onChange={() =>
              update({
                agentHooks: { ...current.agentHooks, [family]: !current.agentHooks[family] }
              })
            }
          />
        ))}
        <SettingsRow
          label={copy.longChatsTitle}
          description={copy.longChatsDescription}
          control={
            <TokenSavingSelect
              label={copy.longChatsTitle}
              value={current.longChats}
              onChange={(longChats) => update({ longChats })}
              options={[
                { value: 'compact', label: copy.longChatsCompact },
                { value: 'handoff', label: copy.longChatsHandoff },
                { value: 'agent', label: copy.longChatsAgent }
              ]}
            />
          }
        />
        {current.longChats === 'agent' ? null : (
          <SettingsRow
            label={copy.longChatsAtTitle}
            description={copy.longChatsAtDescription}
            control={
              <TokenSavingSelect
                label={copy.longChatsAtTitle}
                value={current.handOffAt}
                onChange={(handOffAt) => update({ handOffAt })}
                options={[
                  { value: '75', label: copy.percent75 },
                  { value: '78', label: copy.percent78 },
                  { value: '80', label: copy.percent80 }
                ]}
              />
            }
          />
        )}
      </SearchableSetting>
    </section>
  )
}
