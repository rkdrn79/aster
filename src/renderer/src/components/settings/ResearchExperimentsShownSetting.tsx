import type { GlobalSettings } from '../../../../shared/global-settings-types'
import { isResearchExperimentsShown } from '../../../../shared/research/research-experiments-shown'
import { SearchableSetting } from './SearchableSetting'
import { SettingsSwitchRow } from './SettingsFormControls'
import { getResearchExperimentsShownSearchEntry } from './research-settings-search'

/** Settings, Research: whether the app offers Experiments and reads Runs for them. */
export function ResearchExperimentsShownSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
}): React.JSX.Element {
  const entry = getResearchExperimentsShownSearchEntry()
  const on = isResearchExperimentsShown(settings)
  return (
    <SearchableSetting {...entry} id={entry.targetSectionId}>
      <SettingsSwitchRow
        label={entry.title}
        description={entry.description}
        checked={on}
        onChange={() => void updateSettings({ researchShowExperiments: !on })}
        ariaLabel={entry.title}
      />
    </SearchableSetting>
  )
}
