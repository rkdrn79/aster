import type { SFTPWrapper } from 'ssh2'
import {
  buildManagedCommandHook,
  createManagedCommandMatcher,
  getSharedManagedScriptPath,
  removeManagedCommands,
  writeManagedScript,
  type HookCommandConfig,
  type HookDefinition,
  type HooksConfig
} from '../agent-hooks/installer-utils'
import { writeManagedScriptRemote } from '../agent-hooks/installer-utils-remote'
import { refreshManagedScriptIfPresent } from '../agent-hooks/managed-hook-script-refresh'
import { POSIX_HOOK_STDIN_DRAIN_COMMAND } from '../agent-hooks/hook-stdin-contract'
import { AGENT_HOOK_RUNTIME_BUNDLE } from './agent-hook-runtime-bundle.generated'
import {
  AGENT_HOOK_BUNDLE_FILE_NAME,
  AGENT_HOOK_SCRIPT_FILE_NAME,
  getAgentHookWrapperScript
} from './agent-hook-runtime-script'
import { claudeVersionReaches, parseClaudeCliVersion } from './claude-hook-event-versions'

/**
 * Oldest Claude the runtime was verified on (PostToolUse `updatedToolOutput` for every tool,
 * PreCompact stdout as instructions, SessionStart `compact`). An unresolved version leaves
 * whatever an earlier install that knew the version wrote.
 */
export const AGENT_HOOK_MIN_CLAUDE_VERSION = '2.1.282'

/** The brief events call back into the CLI, so they get longer than the 10 s status default. */
const BRIEF_EVENT_TIMEOUT_SECONDS = 15

type AgentHookEventEntry = { eventName: string; matcher?: string; timeout?: number }

/**
 * Its own definitions beside the status hook's and the poll guard's, so no install sweeps another.
 * PreCompact lives only here: the status hook must never see it (claude-compact-completion.ts).
 */
export const AGENT_HOOK_EVENT_ENTRIES: readonly AgentHookEventEntry[] = [
  { eventName: 'SessionStart', timeout: BRIEF_EVENT_TIMEOUT_SECONDS },
  { eventName: 'PreCompact', timeout: BRIEF_EVENT_TIMEOUT_SECONDS },
  { eventName: 'UserPromptSubmit' },
  { eventName: 'PreToolUse', matcher: '*' },
  { eventName: 'PostToolUse', matcher: '*' },
  { eventName: 'PostToolUseFailure', matcher: '*' },
  { eventName: 'Stop' }
]

export function getAgentHookScriptPath(): string {
  return getSharedManagedScriptPath(AGENT_HOOK_SCRIPT_FILE_NAME)
}

export function getAgentHookBundlePath(): string {
  return getSharedManagedScriptPath(AGENT_HOOK_BUNDLE_FILE_NAME)
}

/** HOME-relative with the event as its argument, so one settings file serves every host. */
export function getAgentHookCommand(eventName: string, timeout?: number): HookCommandConfig {
  const script = `"\${HOME-}/.orca/agent-hooks/${AGENT_HOOK_SCRIPT_FILE_NAME}"`
  return buildManagedCommandHook(
    `if [ -n "\${HOME-}" ] && [ -f ${script} ] && [ -r ${script} ]; then /bin/sh ${script} ${eventName}; else ${POSIX_HOOK_STDIN_DRAIN_COMMAND}; fi`,
    timeout
  )
}

type InstallTarget = { agent: string; platform: NodeJS.Platform | 'posix'; claudeVersion?: string }

/** Claude only, POSIX only (the wrapper is sh), and only a Claude that has the output fields. */
export function agentHookRuntimeAction(target: InstallTarget): 'install' | 'retire' | 'leave' {
  if (target.agent !== 'claude') {
    return 'leave'
  }
  if (target.platform === 'win32') {
    return 'retire'
  }
  if (claudeVersionReaches(target.claudeVersion, AGENT_HOOK_MIN_CLAUDE_VERSION)) {
    return 'install'
  }
  return parseClaudeCliVersion(target.claudeVersion) === null ? 'leave' : 'retire'
}

export function applyAgentHookRuntimeHooks(config: HooksConfig, install: boolean): HooksConfig {
  const isRuntime = createManagedCommandMatcher(AGENT_HOOK_SCRIPT_FILE_NAME)
  const hooks = { ...config.hooks }
  for (const entry of AGENT_HOOK_EVENT_ENTRIES) {
    const current = hooks[entry.eventName]
    const cleaned = Array.isArray(current) ? removeManagedCommands(current, isRuntime) : []
    const definition: HookDefinition = {
      ...(entry.matcher ? { matcher: entry.matcher } : {}),
      hooks: [getAgentHookCommand(entry.eventName, entry.timeout)]
    }
    const next = install ? [...cleaned, definition] : cleaned
    if (next.length) {
      hooks[entry.eventName] = next
    } else {
      delete hooks[entry.eventName]
    }
  }
  return { ...config, hooks }
}

export function hasAgentHookRuntimeHooks(config: HooksConfig): boolean {
  const isRuntime = createManagedCommandMatcher(AGENT_HOOK_SCRIPT_FILE_NAME)
  return Object.values(config.hooks ?? {}).some(
    (definitions) =>
      Array.isArray(definitions) &&
      definitions.some((definition) =>
        (definition.hooks ?? []).some((hook) => isRuntime(hook.command))
      )
  )
}

function plan(
  config: HooksConfig,
  target: InstallTarget
): { config: HooksConfig; writeFiles: boolean } {
  const action = agentHookRuntimeAction(target)
  if (action === 'install') {
    return { config: applyAgentHookRuntimeHooks(config, true), writeFiles: true }
  }
  if (action === 'retire' && hasAgentHookRuntimeHooks(config)) {
    return { config: applyAgentHookRuntimeHooks(config, false), writeFiles: false }
  }
  return { config, writeFiles: false }
}

// The ClaudeHookService steps, beside the poll guard's. Files are written before the settings
// that name them, so settings never point at a missing script.

/** `ClaudeHookService.install` on this host (the default home or a profile config folder). */
export function install(config: HooksConfig, agent: string, claudeVersion?: string): HooksConfig {
  const next = plan(config, { agent, platform: process.platform, claudeVersion })
  if (next.writeFiles) {
    writeManagedScript(getAgentHookBundlePath(), AGENT_HOOK_RUNTIME_BUNDLE)
    writeManagedScript(getAgentHookScriptPath(), getAgentHookWrapperScript())
  }
  return next.config
}

/** `ClaudeHookService.installRemote`: SSH hosts and WSL guests, always POSIX. */
export async function installRemote(
  sftp: SFTPWrapper,
  remoteHome: string,
  config: HooksConfig,
  agent: string,
  claudeVersion?: string
): Promise<HooksConfig> {
  const next = plan(config, { agent, platform: 'posix', claudeVersion })
  if (next.writeFiles) {
    const dir = `${remoteHome.replace(/\/$/, '')}/.orca/agent-hooks`
    await writeManagedScriptRemote(
      sftp,
      `${dir}/${AGENT_HOOK_BUNDLE_FILE_NAME}`,
      AGENT_HOOK_RUNTIME_BUNDLE
    )
    await writeManagedScriptRemote(
      sftp,
      `${dir}/${AGENT_HOOK_SCRIPT_FILE_NAME}`,
      getAgentHookWrapperScript()
    )
  }
  return next.config
}

/** Entries Orca wrote for Claude are in these settings, e.g. for `remove()` to take out. */
export function present(config: HooksConfig, agent: string): boolean {
  return agent === 'claude' && hasAgentHookRuntimeHooks(config)
}

/** An app update brings a new bundle; hosts that have the runtime get it without a reinstall. */
export async function refreshFiles(agent: string): Promise<void> {
  if (agent === 'claude') {
    await refreshManagedScriptIfPresent(getAgentHookBundlePath(), AGENT_HOOK_RUNTIME_BUNDLE)
    await refreshManagedScriptIfPresent(getAgentHookScriptPath(), getAgentHookWrapperScript())
  }
}
