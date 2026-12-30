// Aster's "Token saving" settings and the env each Claude launch carries for them.

export const CLAUDE_AUTO_COMPACT_WINDOWS = ['off', '200k', '300k', '500k'] as const
export const CLAUDE_SUBAGENT_MODELS = ['same', 'sonnet', 'haiku'] as const
export const CLAUDE_COMMAND_OUTPUT_CAPS = ['default', '15k'] as const
/** Context fractions, in percent, at which Aster acts on a long chat (summary or handoff). */
export const CHAT_HANDOFF_THRESHOLDS = ['75', '78', '80'] as const
/** What Aster does with a long chat at a task boundary: `compact` runs the agent's own summary in
 *  the same chat, `handoff` continues in a fresh session, `agent` leaves it to the agent's own
 *  auto-summary. */
export const LONG_CHAT_ACTIONS = ['compact', 'handoff', 'agent'] as const

/** Aster's agent hook families (src/cli/agent-hooks): one Token saving switch each. */
export const CLAUDE_AGENT_HOOK_FAMILIES = [
  'compaction',
  'trim',
  'reread',
  'loop',
  'hints',
  'rules'
] as const

export type ClaudeAgentHookFamily = (typeof CLAUDE_AGENT_HOOK_FAMILIES)[number]
export type ClaudeAgentHookSwitches = Record<ClaudeAgentHookFamily, boolean>

export type ClaudeAutoCompactWindow = (typeof CLAUDE_AUTO_COMPACT_WINDOWS)[number]
export type ClaudeSubagentModel = (typeof CLAUDE_SUBAGENT_MODELS)[number]
export type ClaudeCommandOutputCap = (typeof CLAUDE_COMMAND_OUTPUT_CAPS)[number]
export type ChatHandoffThreshold = (typeof CHAT_HANDOFF_THRESHOLDS)[number]
export type LongChatAction = (typeof LONG_CHAT_ACTIONS)[number]

export type ClaudeTokenSavingSettings = {
  autoCompactWindow: ClaudeAutoCompactWindow
  subagentModel: ClaudeSubagentModel
  commandOutputCap: ClaudeCommandOutputCap
  /** Read by Aster's job-polling guard hook; unset in the env means on. */
  blockJobPolling: boolean
  /** Read by Aster's agent hook runtime through ASTER_AGENT_HOOKS. */
  agentHooks: ClaudeAgentHookSwitches
  /** Aster's own policy, not Claude env: what a long chat does at a task boundary once its context
   *  passes `handOffAt`; see shared/chat-handoff-policy. */
  longChats: LongChatAction
  /** Always `longChats === 'handoff'`, written for desktops and servers from before 1.4.9, which
   *  read only this switch (absent meant on). Never read by this build. */
  handOffLongChats: boolean
  handOffAt: ChatHandoffThreshold
  /** Model by work: the model Claude Code subagents start on, taken from the Analysis row of Model by
   *  work while its switch is on. Absent means off, and then `subagentModel` decides. */
  subagentModelByWork?: string
}

export type ClaudeTokenSavingGlobalSettings = {
  /** Every Claude agent Aster launches, here and on connected servers; absent means defaults. */
  claudeTokenSaving?: ClaudeTokenSavingSettings
}

export const DEFAULT_CLAUDE_TOKEN_SAVING: ClaudeTokenSavingSettings = {
  autoCompactWindow: '300k',
  subagentModel: 'sonnet',
  commandOutputCap: '15k',
  blockJobPolling: true,
  agentHooks: {
    compaction: true,
    trim: true,
    reread: true,
    loop: true,
    hints: true,
    rules: true
  },
  longChats: 'compact',
  handOffLongChats: false,
  handOffAt: '78'
}

export const CLAUDE_AUTO_COMPACT_WINDOW_ENV = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW'
export const CLAUDE_SUBAGENT_MODEL_ENV = 'CLAUDE_CODE_SUBAGENT_MODEL'
export const CLAUDE_BASH_MAX_OUTPUT_ENV = 'BASH_MAX_OUTPUT_LENGTH'
export const ASTER_POLL_GUARD_ENV = 'ASTER_POLL_GUARD'
/** Comma-separated families that are on; read by src/cli/agent-hooks/hook-output.ts. */
export const ASTER_AGENT_HOOKS_ENV = 'ASTER_AGENT_HOOKS'

export const CLAUDE_TOKEN_SAVING_ENV_KEYS = [
  CLAUDE_AUTO_COMPACT_WINDOW_ENV,
  CLAUDE_SUBAGENT_MODEL_ENV,
  CLAUDE_BASH_MAX_OUTPUT_ENV,
  ASTER_POLL_GUARD_ENV,
  ASTER_AGENT_HOOKS_ENV
] as const

/**
 * Context-window policy as fractions of the model's window, so 200k and 1M models share it. This is
 * the one place the numbers live: the hook runtime and the long-chat policy
 * (shared/chat-handoff-policy) both read them. Aster computes the fraction from stream-json usage
 * (hooks never see it): trim harder from `trimHarder`, summarize or hand off at a task boundary
 * between `handoffFrom` and `handoffBy` (the choices of the Long chats point; `handoffDefault` is
 * its default), and treat `hard` as the line where Claude's own compaction (and the PreCompact
 * instructions) takes over.
 */
export const CLAUDE_CONTEXT_POLICY = {
  trimHarder: 0.6,
  handoffFrom: Number(CHAT_HANDOFF_THRESHOLDS[0]) / 100,
  handoffDefault: Number(DEFAULT_CLAUDE_TOKEN_SAVING.handOffAt) / 100,
  handoffBy: Number(CHAT_HANDOFF_THRESHOLDS.at(-1)) / 100,
  hard: 0.85
} as const

const AUTO_COMPACT_TOKENS: Record<Exclude<ClaudeAutoCompactWindow, 'off'>, number> = {
  '200k': 200_000,
  '300k': 300_000,
  '500k': 500_000
}

const COMMAND_OUTPUT_CHARS: Record<Exclude<ClaudeCommandOutputCap, 'default'>, number> = {
  '15k': 15_000
}

const SUBAGENT_MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/[\]-]{0,63}$/u

function oneOf<T extends string>(values: readonly T[], value: unknown, fallback: T): T {
  return values.find((entry) => entry === value) ?? fallback
}

/** Saved settings from any version: a missing or unknown field takes its default. */
export function normalizeClaudeTokenSaving(value: unknown): ClaudeTokenSavingSettings {
  const source: Record<string, unknown> = value && typeof value === 'object' ? { ...value } : {}
  const fallback = DEFAULT_CLAUDE_TOKEN_SAVING
  return {
    autoCompactWindow: oneOf(
      CLAUDE_AUTO_COMPACT_WINDOWS,
      source.autoCompactWindow,
      fallback.autoCompactWindow
    ),
    subagentModel: oneOf(CLAUDE_SUBAGENT_MODELS, source.subagentModel, fallback.subagentModel),
    commandOutputCap: oneOf(
      CLAUDE_COMMAND_OUTPUT_CAPS,
      source.commandOutputCap,
      fallback.commandOutputCap
    ),
    blockJobPolling:
      typeof source.blockJobPolling === 'boolean'
        ? source.blockJobPolling
        : fallback.blockJobPolling,
    agentHooks: normalizeAgentHookSwitches(source.agentHooks),
    ...longChatSettings(source.longChats, source.handOffLongChats),
    handOffAt: oneOf(CHAT_HANDOFF_THRESHOLDS, source.handOffAt, fallback.handOffAt),
    ...(typeof source.subagentModelByWork === 'string' &&
    SUBAGENT_MODEL_ID.test(source.subagentModelByWork)
      ? { subagentModelByWork: source.subagentModelByWork }
      : {})
  }
}

/** Saved before 1.4.9 there was only the switch, on by default: on was never an explicit choice of
 *  a fresh session, so it becomes the summary; off leaves long chats to the agent. */
function longChatSettings(
  saved: unknown,
  legacySwitch: unknown
): Pick<ClaudeTokenSavingSettings, 'longChats' | 'handOffLongChats'> {
  const longChats = oneOf(
    LONG_CHAT_ACTIONS,
    saved,
    legacySwitch === false ? 'agent' : DEFAULT_CLAUDE_TOKEN_SAVING.longChats
  )
  return { longChats, handOffLongChats: longChats === 'handoff' }
}

function normalizeAgentHookSwitches(value: unknown): ClaudeAgentHookSwitches {
  const source: Record<string, unknown> = value && typeof value === 'object' ? { ...value } : {}
  const switches = { ...DEFAULT_CLAUDE_TOKEN_SAVING.agentHooks }
  for (const family of CLAUDE_AGENT_HOOK_FAMILIES) {
    const flag = source[family]
    if (typeof flag === 'boolean') {
      switches[family] = flag
    }
  }
  return switches
}

/** The auto-summary point the setting asks Claude for; null leaves Claude's own. */
export function claudeAutoCompactTokens(window: ClaudeAutoCompactWindow): number | null {
  return window === 'off' ? null : AUTO_COMPACT_TOKENS[window]
}

/**
 * The env a Claude launch carries for these settings. Why only non-default choices: "Off",
 * "Same as main" and "Default" mean "Claude decides", so a value the user exported in their
 * shell, or set in ~/.claude/settings.json, keeps applying; any other choice is the user's own
 * Aster decision and wins over an inherited value. Claude reads this env over its
 * `autoCompactWindow` and `bashOutputMaxChars` settings keys, and a settings.json `env` block
 * still wins over this env. A per-agent value in Aster's agent Environment settings is laid
 * over this one by every launch. Older Claude versions ignore names they do not know.
 */
export function claudeTokenSavingEnv(value: unknown): Record<string, string> {
  const settings = normalizeClaudeTokenSaving(value)
  const env: Record<string, string> = {}
  const compactTokens = claudeAutoCompactTokens(settings.autoCompactWindow)
  if (compactTokens !== null) {
    env[CLAUDE_AUTO_COMPACT_WINDOW_ENV] = String(compactTokens)
  }
  if (settings.subagentModelByWork) {
    // The person turned on "Claude Code subagents follow Model by work"; it replaces the choice below.
    env[CLAUDE_SUBAGENT_MODEL_ENV] = settings.subagentModelByWork
  } else if (settings.subagentModel !== 'same') {
    // Claude resolves these aliases to the newest model of that family; forks and an agent
    // definition's own model still win, since _FORCE stays unset.
    env[CLAUDE_SUBAGENT_MODEL_ENV] = settings.subagentModel
  }
  if (settings.commandOutputCap !== 'default') {
    env[CLAUDE_BASH_MAX_OUTPUT_ENV] = String(COMMAND_OUTPUT_CHARS[settings.commandOutputCap])
  }
  // Always explicit, so a guard never reads a value inherited from an outer Aster session.
  env[ASTER_POLL_GUARD_ENV] = settings.blockJobPolling ? '1' : '0'
  env[ASTER_AGENT_HOOKS_ENV] = CLAUDE_AGENT_HOOK_FAMILIES.filter(
    (family) => settings.agentHooks[family]
  ).join(',')
  return env
}

/** claudeTokenSavingEnv without the names the launch's own env sets, such as the agent's
 *  Environment setting, which is the more specific choice. */
export function claudeTokenSavingLaunchEnv(
  value: unknown,
  launchEnv: Readonly<Record<string, string>> = {}
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(claudeTokenSavingEnv(value)).filter(([key]) => !Object.hasOwn(launchEnv, key))
  )
}
