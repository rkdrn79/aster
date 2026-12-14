import type { AgentHookInstallState } from '../../shared/agent-hook-types'

/** What the managed hook events found in a settings file say about the install. */
export function describeManagedHookInstall(
  missing: readonly string[],
  presentCount: number
): { state: AgentHookInstallState; detail: string | null } {
  if (missing.length === 0) {
    return { state: 'installed', detail: null }
  }
  if (presentCount === 0) {
    return { state: 'not_installed', detail: null }
  }
  return {
    state: 'partial',
    detail: `Managed hook missing for events: ${missing.join(', ')}`
  }
}
