import { translate } from '@/i18n/i18n'
import type { AsterOptionalSkill } from '../../../../shared/aster-skill-catalog'
import { searchKeywords, translateSearchKeyword } from './settings-search-keywords'

export const OPTIONAL_SKILLS_SEARCH_ENTRY_ID = 'optional-skills'

export function getOptionalSkillsCopy() {
  return {
    title: translate('settings.agents.optionalSkills.title', 'Optional skills'),
    description: translate(
      'settings.agents.optionalSkills.description',
      "Off by default, because each skill adds its description to every agent's skill list on every turn. A skill you turn on is installed for Claude, Codex, Gemini and Pi on this computer and on connected servers the next time they start."
    ),
    skills: getOptionalSkillSwitchCopy()
  }
}

function getOptionalSkillSwitchCopy(): Record<
  AsterOptionalSkill,
  { title: string; description: string }
> {
  return {
    'aster-jira': {
      title: translate('settings.agents.optionalSkills.jiraTitle', 'Jira'),
      description: translate(
        'settings.agents.optionalSkills.jiraDescription',
        'Work from a linked Jira issue: search, transitions, completion comments and follow-up issues.'
      )
    },
    'aster-jira-tickets': {
      title: translate('settings.agents.optionalSkills.jiraTicketsTitle', 'Jira tickets'),
      description: translate(
        'settings.agents.optionalSkills.jiraTicketsDescription',
        "Read and update Jira tickets through Aster's saved Jira connections."
      )
    },
    'aster-linear': {
      title: translate('settings.agents.optionalSkills.linearTitle', 'Linear'),
      description: translate(
        'settings.agents.optionalSkills.linearDescription',
        'Work from a linked Linear issue: search, workflow states, completion comments and follow-up tickets.'
      )
    },
    'aster-linear-tickets': {
      title: translate('settings.agents.optionalSkills.linearTicketsTitle', 'Linear tickets'),
      description: translate(
        'settings.agents.optionalSkills.linearTicketsDescription',
        'The older name of the Linear skill, for agents and prompts that still call it.'
      )
    },
    'aster-emulator': {
      title: translate('settings.agents.optionalSkills.emulatorTitle', 'iOS Simulator'),
      description: translate(
        'settings.agents.optionalSkills.emulatorDescription',
        "Drive a booted iOS Simulator on a Mac, with the device shown in Aster's emulator pane."
      )
    },
    'aster-emulator-android': {
      title: translate('settings.agents.optionalSkills.emulatorAndroidTitle', 'Android emulator'),
      description: translate(
        'settings.agents.optionalSkills.emulatorAndroidDescription',
        "Drive an Android emulator or phone over adb, with the device shown in Aster's emulator pane."
      )
    }
  }
}

export function getOptionalSkillsSearchKeywords(): string[] {
  const copy = getOptionalSkillsCopy()
  return searchKeywords([
    ...Object.values(copy.skills).map((entry) => entry.title),
    ...translateSearchKeyword('settings.agents.optionalSkills.search.skill', 'skill'),
    ...translateSearchKeyword('settings.agents.optionalSkills.search.skills', 'skills'),
    ...translateSearchKeyword('settings.agents.optionalSkills.search.tickets', 'tickets'),
    ...translateSearchKeyword('settings.agents.optionalSkills.search.emulator', 'emulator'),
    'jira',
    'linear',
    'adb',
    'ios'
  ])
}
