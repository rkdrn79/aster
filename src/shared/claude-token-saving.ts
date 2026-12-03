// Aster's "Token saving" settings and the env each Claude launch carries for them.

export const CLAUDE_AUTO_COMPACT_WINDOWS = ['off', '200k', '300k', '500k'] as const
export const CLAUDE_SUBAGENT_MODELS = ['same', 'sonnet', 'haiku'] as const
export const CLAUDE_COMMAND_OUTPUT_CAPS = ['default', '15k'] as const

export type ClaudeAutoCompactWindow = (typeof CLAUDE_AUTO_COMPACT_WINDOWS)[number]
export type ClaudeSubagentModel = (typeof CLAUDE_SUBAGENT_MODELS)[number]
export type ClaudeCommandOutputCap = (typeof CLAUDE_COMMAND_OUTPUT_CAPS)[number]

export type ClaudeTokenSavingSettings = {
  autoCompactWindow: ClaudeAutoCompactWindow
  subagentModel: ClaudeSubagentModel
  commandOutputCap: ClaudeCommandOutputCap
  /** Read by Aster's job-polling guard hook; unset in the env means on. */
  blockJobPolling: boolean
}

export type ClaudeTokenSavingGlobalSettings = {
  /** Every Claude agent Aster launches, here and on connected servers; absent means defaults. */
  claudeTokenSaving?: ClaudeTokenSavingSettings
}

export const DEFAULT_CLAUDE_TOKEN_SAVING: ClaudeTokenSavingSettings = {
  autoCompactWindow: '300k',
  subagentModel: 'sonnet',
  commandOutputCap: '15k',
  blockJobPolling: true
}

export const CLAUDE_AUTO_COMPACT_WINDOW_ENV = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW'
export const CLAUDE_SUBAGENT_MODEL_ENV = 'CLAUDE_CODE_SUBAGENT_MODEL'
export const CLAUDE_BASH_MAX_OUTPUT_ENV = 'BASH_MAX_OUTPUT_LENGTH'
export const ASTER_POLL_GUARD_ENV = 'ASTER_POLL_GUARD'

export const CLAUDE_TOKEN_SAVING_ENV_KEYS = [
  CLAUDE_AUTO_COMPACT_WINDOW_ENV,
  CLAUDE_SUBAGENT_MODEL_ENV,
  CLAUDE_BASH_MAX_OUTPUT_ENV,
  ASTER_POLL_GUARD_ENV
] as const

const AUTO_COMPACT_TOKENS: Record<Exclude<ClaudeAutoCompactWindow, 'off'>, number> = {
  '200k': 200_000,
  '300k': 300_000,
  '500k': 500_000
}

const COMMAND_OUTPUT_CHARS: Record<Exclude<ClaudeCommandOutputCap, 'default'>, number> = {
  '15k': 15_000
}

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
        : fallback.blockJobPolling
  }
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
  if (settings.subagentModel !== 'same') {
    // Claude resolves these aliases to the newest model of that family; forks and an agent
    // definition's own model still win, since _FORCE stays unset.
    env[CLAUDE_SUBAGENT_MODEL_ENV] = settings.subagentModel
  }
  if (settings.commandOutputCap !== 'default') {
    env[CLAUDE_BASH_MAX_OUTPUT_ENV] = String(COMMAND_OUTPUT_CHARS[settings.commandOutputCap])
  }
  // Always explicit, so a guard never reads a value inherited from an outer Aster session.
  env[ASTER_POLL_GUARD_ENV] = settings.blockJobPolling ? '1' : '0'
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
