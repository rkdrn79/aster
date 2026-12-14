import { RemoteRuntimeRequestConnection } from '../../../shared/remote-runtime-request-connection'
import type { ResearchMirrorRecord } from '../../../shared/research/research-mirror'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import { isOnSameRelay } from './research-mirror-peer-access'

/** The target end of a mirror, as the home server calls it. */
export type ResearchMirrorPeer = {
  call<T>(method: string, params: unknown, timeoutMs?: number): Promise<T>
}

export type HomeMirror = Extract<ResearchMirrorRecord, { role: 'home' }>

const DEFAULT_TIMEOUT_MS = 60_000

/** The target answered and said no; a transport failure is a plain Error and is retried later. */
export class ResearchMirrorPeerError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'ResearchMirrorPeerError'
  }
}

const connections = new Map<string, RemoteRuntimeRequestConnection>()

/**
 * Calls the target through the person's own relay, end to end encrypted to the target's pinned
 * key, with the credential that reaches only the mirror methods there. A relay other than the
 * one this server itself joined is never dialed.
 */
export function relayMirrorPeer(
  mirror: HomeMirror,
  ownRelayUrl: string | null
): ResearchMirrorPeer {
  if (!isOnSameRelay(mirror.connection.endpoint, ownRelayUrl)) {
    throw new ResearchRemoteRefusal(
      `The mirror on ${mirror.target.label} is not on this server's relay. Turn on phone access here with the same relay as ${mirror.target.label}, or register the mirror again.`
    )
  }
  const key = `${mirror.id}\0${mirror.connection.endpoint}\0${mirror.connection.deviceToken}`
  let connection = connections.get(key)
  if (!connection) {
    connection = new RemoteRuntimeRequestConnection({
      endpoint: mirror.connection.endpoint,
      hostPublicKeyB64: mirror.connection.hostPublicKeyB64,
      credential: { kind: 'token', deviceToken: mirror.connection.deviceToken }
    })
    connections.set(key, connection)
  }
  const open = connection
  return {
    call: async <T>(method: string, params: unknown, timeoutMs = DEFAULT_TIMEOUT_MS) => {
      const response = await open.request<T>(method, params, timeoutMs).catch((error: unknown) => {
        throw new Error(
          `${mirror.target.label} did not answer through your relay: ${error instanceof Error ? error.message : String(error)}`
        )
      })
      if (!response.ok) {
        throw new ResearchMirrorPeerError(response.error.code, response.error.message)
      }
      return response.result
    }
  }
}

/** Drops every cached connection, e.g. when a mirror is revoked or the runtime stops. */
export function closeResearchMirrorPeers(mirrorId?: string): void {
  for (const [key, connection] of connections) {
    if (mirrorId === undefined || key.startsWith(`${mirrorId}\0`)) {
      connection.close()
      connections.delete(key)
    }
  }
}
