import type { GlobalSettings } from '../../../../shared/global-settings-types'
import { isResearchWritingOutlineCheckOn } from '../../../../shared/research/research-writing-outline-check'
import { SearchableSetting } from './SearchableSetting'
import { SettingsSwitchRow } from './SettingsFormControls'
import { getResearchWritingOutlineSearchEntry } from './research-settings-search'

/** Settings, Research: whether the Writing agent shows its outline and waits before it drafts. */
export function ResearchWritingOutlineSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
}): React.JSX.Element {
  const entry = getResearchWritingOutlineSearchEntry()
  const on = isResearchWritingOutlineCheckOn(settings)
  return (
    <SearchableSetting {...entry} id={entry.targetSectionId}>
      <SettingsSwitchRow
        label={entry.title}
        description={entry.description}
        checked={on}
        onChange={() => void updateSettings({ researchWritingOutlineCheck: !on })}
        ariaLabel={entry.title}
      />
    </SearchableSetting>
  )
}
