import { z } from 'zod'
import { isTaskProvider } from '../task-providers'
import type { TaskProvider } from '../task-providers'
import { isTuiAgent } from '../tui-agent-config'
import { normalizeDisabledTuiAgents } from '../tui-agent-selection'
import {
  normalizeTuiAgentArgsRecord,
  normalizeTuiAgentEnvRecord
} from '../tui-agent-launch-defaults'
import { MACHINE_NAME_MAX_LENGTH } from '../machine-name'
import { normalizePRBotAuthorOverrides } from '../pr-bot-author-overrides'
import { WorktreeVisibilityDefaultsUpdate } from './worktree-visibility-defaults-params'
import { AGENT_CHAT_PERMISSION_MODES } from '../agent-chat-permission-mode'
import { normalizeClaudeTokenSaving } from '../claude-token-saving'
import { normalizeResearchWatchWakeMode } from '../research/research-watch-wake-mode'
import { normalizeChainTable } from '../model-work-categories'
import { normalizeOptionalAsterSkills } from '../aster-skill-catalog'

export const TaskProviderParam = z.custom<TaskProvider>(isTaskProvider, {
  message: 'Unknown task provider'
})

export const PRBotAuthorOverrideUpdate = z
  .object({ author: z.string(), isBot: z.boolean() })
  .strict()

export const NativeChatSessionOptionPickBase = {
  modelId: z.string().trim().min(1).max(512),
  adoptModelAsLaunchDefault: z.boolean().optional()
}

export const NativeChatSessionOptionPick = z.union([
  z
    .object({
      ...NativeChatSessionOptionPickBase,
      optionId: z.enum(['model', 'effort', 'serviceTier']),
      value: z.string().trim().min(1).max(512)
    })
    .strict(),
  z
    .object({
      ...NativeChatSessionOptionPickBase,
      optionId: z.enum(['fastMode', 'thinking']),
      value: z.boolean()
    })
    .strict()
])

// Any agent Orca launches: picks are keyed by agent id, and every native chat agent remembers them.
const NativeChatSessionOptionAgent = z.string().refine(isTuiAgent, { message: 'Unknown agent' })

export const NativeChatSessionOptionsMutation = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('apply-picks'),
      agent: NativeChatSessionOptionAgent,
      picks: z.array(NativeChatSessionOptionPick).min(1).max(8)
    })
    .strict(),
  z
    .object({
      type: z.literal('clear-model-if-missing'),
      agent: NativeChatSessionOptionAgent,
      availableModelIds: z.array(z.string().trim().min(1).max(512)).min(1).max(256)
    })
    .strict()
])

export const GitHubProjectRef = z
  .object({
    owner: z.string(),
    ownerType: z.enum(['organization', 'user']),
    number: z.number().int(),
    host: z.string().optional()
  })
  .strict()

export const GitHubProjectSettings = z
  .object({
    pinned: z.array(GitHubProjectRef),
    recent: z.array(
      GitHubProjectRef.extend({
        lastOpenedAt: z.string()
      }).strict()
    ),
    lastViewByProject: z.record(z.string(), z.object({ viewId: z.string() }).strict()),
    activeProject: GitHubProjectRef.nullable()
  })
  .strict()

export const SettingsUpdate = z
  .object({
    machineName: z.string().trim().max(MACHINE_NAME_MAX_LENGTH).optional(),
    worktreeVisibilityDefaults: WorktreeVisibilityDefaultsUpdate.optional(),
    defaultTuiAgent: z
      .unknown()
      .transform((value) =>
        value === null || value === 'blank' || isTuiAgent(value) ? value : undefined
      )
      .optional(),
    disabledTuiAgents: z
      .unknown()
      .transform((value) => normalizeDisabledTuiAgents(value))
      .optional(),
    agentDefaultArgs: z
      .unknown()
      .transform((value) => normalizeTuiAgentArgsRecord(value))
      .optional(),
    agentDefaultEnv: z
      .unknown()
      .transform((value) => normalizeTuiAgentEnvRecord(value))
      .optional(),
    defaultTaskSource: TaskProviderParam.optional(),
    visibleTaskProviders: z.array(TaskProviderParam).optional(),
    defaultTaskViewPreset: z
      .enum(['issues', 'my-issues', 'prs', 'my-prs', 'review', 'all'])
      .optional(),
    experimentalNewWorktreeCardStyle: z.boolean().optional(),
    agentStatusHooksEnabled: z.boolean().optional(),
    defaultRepoSelection: z.array(z.string()).nullable().optional(),
    defaultLinearTeamSelection: z.array(z.string()).nullable().optional(),
    compactWorktreeCards: z.boolean().optional(),
    minimaxGroupId: z.string().optional(),
    minimaxUsageModels: z.string().optional(),
    minimaxEndpoint: z.enum(['overseas', 'cn']).optional(),
    zcodePlanSite: z.enum(['zai', 'bigmodel']).optional(),
    githubProjects: GitHubProjectSettings.optional(),
    prBotAuthorOverrides: z
      .unknown()
      .transform((value) => normalizePRBotAuthorOverrides(value))
      .optional(),
    nativeChatPermissionMode: z.enum(AGENT_CHAT_PERMISSION_MODES).optional(),
    // Why: a desktop pushes its Token saving settings so this host's Claude launches match.
    claudeTokenSaving: z
      .unknown()
      .transform((value) => normalizeClaudeTokenSaving(value))
      .optional(),
    // Why: the same push carries "When jobs end", so this host's watch service wakes agents as set.
    researchWatchWakeMode: z
      .unknown()
      .transform((value) => normalizeResearchWatchWakeMode(value))
      .optional(),
    // Why: the person's "Model by work" chains, so `aster research model resolve` here uses them.
    researchModelChains: z
      .unknown()
      .transform((value) => normalizeChainTable(value).categories)
      .optional(),
    // Why: the optional skills switches; this host's skill installer re-runs when the set changes.
    optionalAsterSkills: z
      .unknown()
      .transform((value) => normalizeOptionalAsterSkills(value))
      .optional()
  })
  .strict()
  .default({})
