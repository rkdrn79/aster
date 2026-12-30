import { translate } from '@/i18n/i18n'
import type { ClaudeAgentHookFamily } from '../../../../shared/claude-token-saving'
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
    ),
    agentHooks: getAgentHookSwitchCopy(),
    longChatsTitle: translate('settings.agents.tokenSaving.longChatsTitle', 'Long chats'),
    longChatsDescription: translate(
      'settings.agents.tokenSaving.longChatsDescription',
      "What Aster does when a task step ends, such as a Run starting or finishing or a claim being added, and the chat's context is past the point below. A summary keeps the chat and its instructions, decisions and promises; a fresh session starts from a short state brief."
    ),
    longChatsCompact: translate(
      'settings.agents.tokenSaving.longChatsCompact',
      'Summarize and continue'
    ),
    longChatsHandoff: translate(
      'settings.agents.tokenSaving.longChatsHandoff',
      'Continue in a fresh session'
    ),
    longChatsAgent: translate(
      'settings.agents.tokenSaving.longChatsAgent',
      'Leave it to the agent'
    ),
    longChatsAtTitle: translate('settings.agents.tokenSaving.longChatsAtTitle', 'Act at'),
    longChatsAtDescription: translate(
      'settings.agents.tokenSaving.longChatsAtDescription',
      "Share of the model's context window the chat uses."
    ),
    percent75: translate('settings.agents.tokenSaving.percent75', '75%'),
    percent78: translate('settings.agents.tokenSaving.percent78', '78%'),
    percent80: translate('settings.agents.tokenSaving.percent80', '80%')
  }
}

/** One switch per agent hook family; see src/cli/agent-hooks. */
function getAgentHookSwitchCopy(): Record<
  ClaudeAgentHookFamily,
  { title: string; description: string }
> {
  return {
    compaction: {
      title: translate(
        'settings.agents.tokenSaving.hooks.compactionTitle',
        'Keep research state across summaries'
      ),
      description: translate(
        'settings.agents.tokenSaving.hooks.compactionDescription',
        'When Claude summarizes or resumes a conversation, Aster adds the current research state and tells the summary which IDs and requests to keep.'
      )
    },
    trim: {
      title: translate('settings.agents.tokenSaving.hooks.trimTitle', 'Trim long tool output'),
      description: translate(
        'settings.agents.tokenSaving.hooks.trimDescription',
        'Results over about 4 KB keep their first, last and error lines. The whole output is saved to a file the agent can open.'
      )
    },
    reread: {
      title: translate('settings.agents.tokenSaving.hooks.rereadTitle', 'Skip unchanged rereads'),
      description: translate(
        'settings.agents.tokenSaving.hooks.rereadDescription',
        'An agent that reads an unchanged file again gets a short note instead of the same text. Reading it once more still returns the text.'
      )
    },
    loop: {
      title: translate('settings.agents.tokenSaving.hooks.loopTitle', 'Break loops'),
      description: translate(
        'settings.agents.tokenSaving.hooks.loopDescription',
        'When the same step fails three times, or keeps returning the same result, the agent is told to change course. A job status that has not changed points it to a wait. If it goes on, you get a notification.'
      )
    },
    hints: {
      title: translate('settings.agents.tokenSaving.hooks.hintsTitle', 'Skill hints'),
      description: translate(
        'settings.agents.tokenSaving.hooks.hintsDescription',
        'Points agents to the matching Aster skill once per conversation, from what you ask and what they run.'
      )
    },
    rules: {
      title: translate('settings.agents.tokenSaving.hooks.rulesTitle', 'Research rules'),
      description: translate(
        'settings.agents.tokenSaving.hooks.rulesDescription',
        'Applies Aster research rules, such as running training through run exec. A rule can block a step, add a warning, or ask an agent to register a launch as a Run before it finishes. A step blocked three times in a row is reported to you.'
      )
    }
  }
}

export function getClaudeTokenSavingSearchKeywords(): string[] {
  const copy = getClaudeTokenSavingCopy()
  return searchKeywords([
    copy.autoCompactTitle,
    copy.subagentModelTitle,
    copy.outputCapTitle,
    copy.pollGuardTitle,
    ...Object.values(copy.agentHooks).map((entry) => entry.title),
    copy.longChatsTitle,
    ...translateSearchKeyword('settings.agents.tokenSaving.search.tokens', 'tokens'),
    ...translateSearchKeyword('settings.agents.tokenSaving.search.context', 'context'),
    ...translateSearchKeyword('settings.agents.tokenSaving.search.compact', 'compact'),
    ...translateSearchKeyword('settings.agents.tokenSaving.search.handoff', 'handoff'),
    ...translateSearchKeyword('settings.agents.tokenSaving.search.cost', 'cost'),
    'claude',
    'sonnet',
    'haiku',
    'slurm'
  ])
}
