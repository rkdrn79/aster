import { translate } from '@/i18n/i18n'
import { searchKeywords, translateSearchKeyword } from './settings-search-keywords'

export const CLAUDE_TOKEN_SAVING_SEARCH_ENTRY_ID = 'claude-token-saving'

export function getClaudeTokenSavingCopy() {
  return {
    title: translate('settings.agents.tokenSaving.title', 'Token saving'),
    description: translate(
      'settings.agents.tokenSaving.description',
      'Applies to every Claude agent Aster starts, on this computer and on connected servers. Agents started after a change use it.'
    ),
    autoCompactTitle: translate(
      'settings.agents.tokenSaving.autoCompactTitle',
      'Auto-summary point'
    ),
    autoCompactDescription: translate(
      'settings.agents.tokenSaving.autoCompactDescription',
      "Claude summarizes the conversation once its context reaches this size, so later calls stay smaller. Off keeps Claude's own point, near the model's full window."
    ),
    off: translate('settings.agents.tokenSaving.off', 'Off'),
    tokens200k: translate('settings.agents.tokenSaving.tokens200k', '200k'),
    tokens300k: translate('settings.agents.tokenSaving.tokens300k', '300k'),
    tokens500k: translate('settings.agents.tokenSaving.tokens500k', '500k'),
    subagentModelTitle: translate(
      'settings.agents.tokenSaving.subagentModelTitle',
      'Subagent model'
    ),
    subagentModelDescription: translate(
      'settings.agents.tokenSaving.subagentModelDescription',
      'Model for subagents that do not name their own. Forks keep the main model.'
    ),
    sameAsMain: translate('settings.agents.tokenSaving.sameAsMain', 'Same as main'),
    sonnet: translate('settings.agents.tokenSaving.sonnet', 'Sonnet'),
    haiku: translate('settings.agents.tokenSaving.haiku', 'Haiku'),
    outputCapTitle: translate('settings.agents.tokenSaving.outputCapTitle', 'Command output cap'),
    outputCapDescription: translate(
      'settings.agents.tokenSaving.outputCapDescription',
      "Most characters of one command's output Claude keeps in its context. Claude's default is 30k."
    ),
    claudeDefault: translate('settings.agents.tokenSaving.claudeDefault', 'Claude default'),
    outputCap15k: translate('settings.agents.tokenSaving.outputCap15k', '15k characters'),
    pollGuardTitle: translate('settings.agents.tokenSaving.pollGuardTitle', 'Block job polling'),
    pollGuardDescription: translate(
      'settings.agents.tokenSaving.pollGuardDescription',
      'Stops agents from looping on sleep or squeue while a job runs. They set a watch and Aster wakes them when it ends.'
    )
  }
}

export function getClaudeTokenSavingSearchKeywords(): string[] {
  const copy = getClaudeTokenSavingCopy()
  return searchKeywords([
    copy.autoCompactTitle,
    copy.subagentModelTitle,
    copy.outputCapTitle,
    copy.pollGuardTitle,
    ...translateSearchKeyword('settings.agents.tokenSaving.search.tokens', 'tokens'),
    ...translateSearchKeyword('settings.agents.tokenSaving.search.context', 'context'),
    ...translateSearchKeyword('settings.agents.tokenSaving.search.compact', 'compact'),
    ...translateSearchKeyword('settings.agents.tokenSaving.search.cost', 'cost'),
    'claude',
    'sonnet',
    'haiku',
    'slurm'
  ])
}
