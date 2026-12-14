import { useAppStore } from '@/store'
import {
  fetchProviderAccountsSnapshot,
  type ProviderAccountsSnapshot
} from '@/runtime/runtime-provider-accounts-client'
import { structuredAgentSessionTargetForHost } from '@/runtime/structured-agent-session-owner'
import {
  claudeSignInState,
  codexSignInState,
  type ProviderSignInState
} from '../../../../shared/provider-sign-in-state'
import type { RateLimitState } from '../../../../shared/rate-limit-types'

// Whether Claude and Codex are signed in on the host a worker will start on. A cross-model review
// should not move to a provider that cannot start there, so research-model-route asks this first.

export type WorkerProviderSignIns = { claude: ProviderSignInState; codex: ProviderSignInState }

const UNKNOWN: WorkerProviderSignIns = { claude: 'unknown', codex: 'unknown' }
const READ_TIMEOUT_MS = 4_000

/** The two providers' sign-in from one accounts snapshot and the host's usage readings. */
export function signInsFromSnapshot(
  snapshot: Pick<ProviderAccountsSnapshot, 'claude' | 'codex'>,
  limits: Pick<RateLimitState, 'claude' | 'codex'> | null
): WorkerProviderSignIns {
  return {
    claude: claudeSignInState({ accounts: snapshot.claude, limits: limits?.claude }),
    codex: codexSignInState({ accounts: snapshot.codex, limits: limits?.codex })
  }
}

/**
 * The sign-in of both providers on `hostId`, read where the host is: this app for a local host, the
 * server's account snapshot for a paired one. Anything that cannot be read in time is unknown, which
 * never blocks a provider.
 */
export async function readWorkerProviderSignIns(
  hostId: string | null | undefined
): Promise<WorkerProviderSignIns> {
  const target = structuredAgentSessionTargetForHost(hostId)
  if (!target) {
    return UNKNOWN
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const snapshot = await Promise.race([
      fetchProviderAccountsSnapshot(target),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), READ_TIMEOUT_MS)
      })
    ])
    if (!snapshot) {
      return UNKNOWN
    }
    // Why the store for this app: a local snapshot carries accounts only, and the usage readings live here.
    const limits = target.kind === 'local' ? useAppStore.getState().rateLimits : snapshot.rateLimits
    return signInsFromSnapshot(snapshot, limits)
  } catch {
    return UNKNOWN
  } finally {
    clearTimeout(timer)
  }
}
