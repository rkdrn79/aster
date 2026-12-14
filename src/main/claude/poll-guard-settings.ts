import type { SFTPWrapper } from 'ssh2'
import {
  buildManagedCommandHook,
  createManagedCommandMatcher,
  getSharedManagedScriptPath,
  removeManagedCommands,
  writeManagedScript,
  type HookCommandConfig,
  type HooksConfig
} from '../agent-hooks/installer-utils'
import { writeManagedScriptRemote } from '../agent-hooks/installer-utils-remote'
import { refreshManagedScriptIfPresent } from '../agent-hooks/managed-hook-script-refresh'
import { wrapRuntimeHomePosixHookCommand } from '../agent-hooks/runtime-home-hook-command'
import type { ClaudeManagedHookPlan } from './claude-managed-hook-events'
import {
  CLAUDE_POLL_GUARD_SCRIPT_BASE_NAME,
  CLAUDE_POLL_GUARD_SCRIPT_FILE_NAME,
  getClaudePollGuardScript
} from './poll-guard-script'

const POLL_GUARD_EVENT = 'PreToolUse'
/**
 * Bash, plus the tools a model reads a background task with: BashOutput and TaskOutput (older
 * Claude) and Read of the task's `.output` file (Claude 2.1.309 removed TaskOutput). The script
 * allows every other payload at once, so a Read of an ordinary file stays a fast pass.
 */
const POLL_GUARD_MATCHER = 'Bash|BashOutput|TaskOutput|Read'

export function getClaudePollGuardScriptPath(): string {
  return getSharedManagedScriptPath(CLAUDE_POLL_GUARD_SCRIPT_FILE_NAME)
}

/** HOME-relative, so one settings entry serves every host the settings file reaches. */
export function getClaudePollGuardHook(): HookCommandConfig {
  return buildManagedCommandHook(
    wrapRuntimeHomePosixHookCommand(CLAUDE_POLL_GUARD_SCRIPT_BASE_NAME)
  )
}

/**
 * Whether this install writes the guard: Claude itself, on a POSIX host, with a CLI that knows
 * PreToolUse. Windows is skipped: the guard is POSIX sh plus awk, and a Windows Claude runs hooks
 * through cmd or PowerShell; its agents keep working unguarded.
 */
export function shouldInstallClaudePollGuard(
  plan: ClaudeManagedHookPlan,
  options: { agent: string; platform: NodeJS.Platform | 'posix' }
): boolean {
  return (
    options.agent === 'claude' &&
    options.platform !== 'win32' &&
    plan.install.some((event) => event.eventName === POLL_GUARD_EVENT)
  )
}

/**
 * The guard is its own PreToolUse definition (see POLL_GUARD_MATCHER) beside the status hook's `*`
 * entry, so neither install sweeps the other: each matcher only knows its own script name. An
 * install made with an older matcher is replaced: the managed entry is removed, then re-added.
 */
export function applyClaudePollGuardHook(config: HooksConfig, install: boolean): HooksConfig {
  const isGuard = createManagedCommandMatcher(CLAUDE_POLL_GUARD_SCRIPT_FILE_NAME)
  const current = config.hooks?.[POLL_GUARD_EVENT]
  const cleaned = Array.isArray(current) ? removeManagedCommands(current, isGuard) : []
  const next = install
    ? [...cleaned, { matcher: POLL_GUARD_MATCHER, hooks: [getClaudePollGuardHook()] }]
    : cleaned
  const hooks = { ...config.hooks }
  if (next.length) {
    hooks[POLL_GUARD_EVENT] = next
  } else {
    delete hooks[POLL_GUARD_EVENT]
  }
  return { ...config, hooks }
}

export function hasClaudePollGuardHook(config: HooksConfig): boolean {
  const isGuard = createManagedCommandMatcher(CLAUDE_POLL_GUARD_SCRIPT_FILE_NAME)
  const definitions = config.hooks?.[POLL_GUARD_EVENT]
  return (
    Array.isArray(definitions) &&
    definitions.some((definition) => (definition.hooks ?? []).some((hook) => isGuard(hook.command)))
  )
}

/** Settings with the guard for this install, or without a guard a past install left behind. */
function plan(
  config: HooksConfig,
  hookPlan: ClaudeManagedHookPlan,
  agent: string,
  platform: NodeJS.Platform | 'posix'
): { config: HooksConfig; writeScript: boolean } {
  if (shouldInstallClaudePollGuard(hookPlan, { agent, platform })) {
    return { config: applyClaudePollGuardHook(config, true), writeScript: true }
  }
  return present(config, agent)
    ? { config: applyClaudePollGuardHook(config, false), writeScript: false }
    : { config, writeScript: false }
}

// The ClaudeHookService steps, short enough to sit beside the status hook's own. Each writes the
// script before returning settings that name it, so settings never point at a missing file.

/** `ClaudeHookService.install` on this host. */
export function install(
  config: HooksConfig,
  hookPlan: ClaudeManagedHookPlan,
  agent: string
): HooksConfig {
  const next = plan(config, hookPlan, agent, process.platform)
  if (next.writeScript) {
    writeManagedScript(getClaudePollGuardScriptPath(), getClaudePollGuardScript())
  }
  return next.config
}

/** `ClaudeHookService.installRemote`: SSH hosts and WSL guests, always POSIX. */
export async function installRemote(
  sftp: SFTPWrapper,
  remoteHome: string,
  config: HooksConfig,
  hookPlan: ClaudeManagedHookPlan,
  agent: string
): Promise<HooksConfig> {
  const next = plan(config, hookPlan, agent, 'posix')
  if (next.writeScript) {
    const dir = `${remoteHome.replace(/\/$/, '')}/.orca/agent-hooks`
    await writeManagedScriptRemote(
      sftp,
      `${dir}/${CLAUDE_POLL_GUARD_SCRIPT_FILE_NAME}`,
      getClaudePollGuardScript()
    )
  }
  return next.config
}

/** A guard entry Orca wrote for Claude is in these settings, e.g. for `remove()` to take out. */
export function present(config: HooksConfig, agent: string): boolean {
  return agent === 'claude' && hasClaudePollGuardHook(config)
}

export async function refreshScript(agent: string): Promise<void> {
  if (agent === 'claude') {
    await refreshManagedScriptIfPresent(getClaudePollGuardScriptPath(), getClaudePollGuardScript())
  }
}
