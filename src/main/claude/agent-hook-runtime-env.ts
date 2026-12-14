import { AGENT_HOOK_NODE_ENV, AGENT_HOOK_NODE_IS_ELECTRON_ENV } from './agent-hook-runtime-script'

/**
 * Names this process's own runtime for the agent hook wrapper, so a host needs no `node` on PATH:
 * Electron run as Node on the desktop, orcad's pinned Node on a server. Returns what it set.
 * Not for WSL panes, whose hooks run inside the guest, where this Windows path means nothing.
 */
export function applyAgentHookRuntimeEnv(env: Record<string, string>): Record<string, string> {
  const set: Record<string, string> = { [AGENT_HOOK_NODE_ENV]: process.execPath }
  if (process.versions.electron) {
    set[AGENT_HOOK_NODE_IS_ELECTRON_ENV] = '1'
  } else {
    delete env[AGENT_HOOK_NODE_IS_ELECTRON_ENV]
  }
  Object.assign(env, set)
  return set
}

/** A WSL pane: drop any copy inherited from the Windows side. */
export function clearAgentHookRuntimeEnv(env: Record<string, string>): void {
  delete env[AGENT_HOOK_NODE_ENV]
  delete env[AGENT_HOOK_NODE_IS_ELECTRON_ENV]
}
