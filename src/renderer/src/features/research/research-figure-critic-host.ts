import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { structuredAgentSessionTargetForHost } from '@/runtime/structured-agent-session-owner'
import { RESEARCH_WORKERS_METHODS } from '../../../../shared/research/research-inbox'

// Who starts an art director (docs/ASTER-MAC-OFF.md D2): the host that owns the project does,
// from the figure's record, with this window closed too. This window starts one only when the
// host cannot: an older host with no worker service, an SSH host no Aster server runs on, or a
// host that has not started the one an ask is waiting for after `HOST_START_GRACE_MS`.

/** How long the host is given to start the art director an ask names before this window does. */
export const HOST_START_GRACE_MS = 45_000
const SUPPORTED_FRESH_MS = 5 * 60_000
const UNSUPPORTED_FRESH_MS = 30_000

type Answer = { supported: boolean; at: number }
const answers = new Map<string, Answer>()

export type HostWorkerProbe = (hostId: string, workspaceId: string) => Promise<boolean>

/** True when the host answers `researchWorkers.list`: it runs the worker service. */
export const probeHostWorkers: HostWorkerProbe = async (hostId, workspaceId) => {
  const target = structuredAgentSessionTargetForHost(hostId)
  if (!target) {
    return false
  }
  try {
    await callRuntimeRpc(target, RESEARCH_WORKERS_METHODS.list, { worktree: `id:${workspaceId}` })
    return true
  } catch {
    // method_not_found on an older host, or a worker service that is not running yet.
    return false
  }
}

/** Whether the host starts art directors itself, remembered for a few minutes. */
export async function hostStartsArtDirectors(
  owner: { hostId: string; workspaceId: string },
  probe: HostWorkerProbe = probeHostWorkers,
  now: () => number = Date.now
): Promise<boolean> {
  const known = answers.get(owner.hostId)
  if (known && now() - known.at < (known.supported ? SUPPORTED_FRESH_MS : UNSUPPORTED_FRESH_MS)) {
    return known.supported
  }
  const supported = await probe(owner.hostId, owner.workspaceId)
  answers.set(owner.hostId, { supported, at: now() })
  return supported
}

/** Test seam. */
export function forgetHostWorkerAnswers(): void {
  answers.clear()
}
