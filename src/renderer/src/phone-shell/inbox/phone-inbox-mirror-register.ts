import {
  findResearchMirrorServer,
  registerResearchMirror,
  researchMirrorFormProblems,
  researchMirrorTerms,
  type ResearchMirrorCall,
  type ResearchMirrorForm
} from '@/features/research/research-mirror-registration'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import type {
  ResearchMirrorListing,
  ResearchMirrorRequest
} from '../../../../shared/research/research-mirror'
import type { PhoneInboxHostApi } from './phone-inbox-host-api'
import type { PhoneInboxEntry } from './phone-inbox-model'

// Registering a mirror from the phone: the same two calls the desktop makes, admit on the target
// server and then adopt on the home server, through the phone's own connection to each. Both
// servers must be paired with this phone; the phone never approves a mirror it did not register.

export type PhoneMirrorServer = { id: string; name: string }

/** Which paired server the agent's `--on <name>` means, or what the person has to do about it. */
export type PhoneMirrorTarget =
  | { status: 'ready'; target: PhoneMirrorServer }
  /** No paired server carries that name; the person says which one it is. */
  | { status: 'choose'; candidates: PhoneMirrorServer[] }
  /** The phone is paired with no server but the home one. */
  | { status: 'pair-first' }

export function resolvePhoneMirrorTarget(
  entry: Pick<PhoneInboxEntry, 'hostId'>,
  request: Pick<ResearchMirrorRequest, 'server'>,
  paired: readonly PhoneMirrorServer[],
  chosenId: string | null = null
): PhoneMirrorTarget {
  const candidates = paired.filter((host) => host.id !== entry.hostId)
  if (candidates.length === 0) {
    return { status: 'pair-first' }
  }
  const chosen = chosenId ? candidates.find((host) => host.id === chosenId) : undefined
  if (chosen) {
    return { status: 'ready', target: chosen }
  }
  // Why the desktop's own matcher: the agent's name matches the name the person gave the server.
  const named = findResearchMirrorServer(request.server, candidates, new Map())
  return named ? { status: 'ready', target: named } : { status: 'choose', candidates }
}

export function phoneMirrorFormProblems(
  form: ResearchMirrorForm
): ReturnType<typeof researchMirrorFormProblems> {
  return researchMirrorFormProblems(form)
}

const MIRROR_CALL_TIMEOUT_MS = 60_000

/** The registration's calls, each sent to the paired server its target names. */
export function phoneMirrorCall(api: PhoneInboxHostApi): ResearchMirrorCall {
  return <T>(target: RuntimeClientTarget, method: string, params: unknown): Promise<T> => {
    if (target.kind !== 'environment') {
      return Promise.reject(new Error('The phone reaches a server by its pairing only.'))
    }
    // Why not api.call's default: admit may wait on the target's relay.
    return api.call<T>(target.environmentId, method, params, { timeoutMs: MIRROR_CALL_TIMEOUT_MS })
  }
}

/**
 * Admits the mirror on the target, adopts it on the home server (undoing the target's half when
 * the home refuses), and resolves to the listing. Throws the refusal's own words.
 */
export function registerPhoneMirror(input: {
  api: PhoneInboxHostApi
  entry: Pick<PhoneInboxEntry, 'hostId' | 'hostName'>
  request: ResearchMirrorRequest
  target: PhoneMirrorServer
  form: ResearchMirrorForm
}): Promise<ResearchMirrorListing> {
  const { api, entry, request, target, form } = input
  return registerResearchMirror(
    {
      home: { kind: 'environment', environmentId: entry.hostId },
      target: { kind: 'environment', environmentId: target.id },
      terms: researchMirrorTerms(request, form, request.home ?? entry.hostName),
      server: request.server
    },
    phoneMirrorCall(api)
  )
}
