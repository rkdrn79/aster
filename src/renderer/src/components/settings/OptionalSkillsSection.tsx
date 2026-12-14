import type React from 'react'
import type { GlobalSettings } from '../../../../shared/global-settings-types'
import {
  ASTER_OPTIONAL_SKILLS,
  normalizeOptionalAsterSkills,
  type AsterOptionalSkill
} from '../../../../shared/aster-skill-catalog'
import { getOptionalSkillsCopy, getOptionalSkillsSearchKeywords } from './optional-skills-copy'
import { SearchableSetting } from './SearchableSetting'
import { SettingsSubsectionHeader, SettingsSwitchRow } from './SettingsFormControls'

type OptionalSkillsSectionProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
}

/** Orca's leftover skills, each installed only when switched on; see shared/aster-skill-catalog. */
export function OptionalSkillsSection({
  settings,
  updateSettings
}: OptionalSkillsSectionProps): React.JSX.Element {
  const copy = getOptionalSkillsCopy()
  const enabled = new Set(normalizeOptionalAsterSkills(settings.optionalAsterSkills))
  const toggle = (skill: AsterOptionalSkill): void => {
    const next = new Set(enabled)
    if (next.has(skill)) {
      next.delete(skill)
    } else {
      next.add(skill)
    }
    void updateSettings({ optionalAsterSkills: normalizeOptionalAsterSkills([...next]) })
  }
  return (
    <section className="space-y-2">
      <SettingsSubsectionHeader title={copy.title} description={copy.description} />
      <SearchableSetting
        title={copy.title}
        description={copy.description}
        keywords={getOptionalSkillsSearchKeywords()}
        className="divide-y divide-border/40"
      >
        {ASTER_OPTIONAL_SKILLS.map((skill) => (
          <SettingsSwitchRow
            key={skill}
            label={copy.skills[skill].title}
            description={copy.skills[skill].description}
            checked={enabled.has(skill)}
            onChange={() => toggle(skill)}
          />
        ))}
      </SearchableSetting>
    </section>
  )
}
