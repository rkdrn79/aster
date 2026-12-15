import { z } from 'zod'
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host'
import { callResearchHostOrcad } from './research-gpu-policy-push'

// Who releases a host's held jobs (docs/ASTER-MAC-OFF.md D3). The Aster server on an SSH host
// releases its own held jobs with this computer closed, and says so in `researchGpu.status`
// (`releaseOwner: 'host'`). This desktop asks before it releases for that host, and skips it
// while the server answers that it does, so two schedulers never read the same free GPUs and
// both take them. A server that does not answer, or is older than the field, is released from
// here as before.

const ASK_TIMEOUT_MS = 8_000
/** Said yes this long ago: trusted without asking again, so a pass costs no call per host. */
export const HOST_OWNS_RELEASE_FRESH_MS = 3 * 60_000
/** Said no (or nothing) this long ago: asked again then. */
export const HOST_DOES_NOT_OWN_RELEASE_FRESH_MS = 90_000

/** The part of `researchGpu.status` this reads: an older server has no `releaseOwner`. */
const statusSchema = z.object({
  servers: z.array(z.object({ releaseOwner: z.string().optional() }).passthrough())
})

export type ReleaseOwnerAsk = (targetId: string) => Promise<boolean>

/** Asks the server's own `researchGpu.status` whether it releases for its host. */
export async function askHostReleaseOwner(targetId: string): Promise<boolean> {
  const response = await callResearchHostOrcad(
    targetId,
    'researchGpu.status',
    { server: LOCAL_EXECUTION_HOST_ID },
    ASK_TIMEOUT_MS
  )
  if (!response.ok) {
    return false
  }
  const status = statusSchema.safeParse(response.result)
  return status.success && status.data.servers.some((server) => server.releaseOwner === 'host')
}

export function createResearchGpuHostReleaseCheck(
  ask: ReleaseOwnerAsk = askHostReleaseOwner,
  now: () => number = Date.now
): (targetId: string) => Promise<boolean> {
  const answers = new Map<string, { owns: boolean; at: number }>()
  return async (targetId) => {
    const known = answers.get(targetId)
    if (
      known &&
      now() - known.at <
        (known.owns ? HOST_OWNS_RELEASE_FRESH_MS : HOST_DOES_NOT_OWN_RELEASE_FRESH_MS)
    ) {
      return known.owns
    }
    const owns = await ask(targetId).catch(() => false)
    answers.set(targetId, { owns, at: now() })
    return owns
  }
}
