import type {
  RuntimeHostStatusResponse,
  RuntimeHostStatusSnapshot
} from '../../../../shared/runtime-host-status'
import { WebRuntimeClient } from '../web-runtime-client'
import type { WebRuntimeCredentialSource } from '../web-runtime-credential-source'
import {
  getPreferredWebRuntimeConnection,
  type StoredWebRuntimeEnvironment
} from '../web-runtime-environment'

/**
 * The other paired servers' own sockets, one each, opened on the first call to them. The app's
 * workspaces and terminals never use them; the inbox and the mirror form do.
 */
const peerClients = new Map<string, { client: WebRuntimeClient; revision: number }>()
const peerStatusListeners = new Set<(snapshot: RuntimeHostStatusSnapshot) => void>()
const peerStatusByEnvironmentId = new Map<string, RuntimeHostStatusSnapshot>()

/** Connection snapshots of the paired servers that are not the active one. */
export function subscribePeerRuntimeStatus(
  callback: (snapshot: RuntimeHostStatusSnapshot) => void
): () => void {
  peerStatusListeners.add(callback)
  return () => {
    peerStatusListeners.delete(callback)
  }
}

export function readPeerRuntimeStatusSnapshot(
  environmentId: string
): RuntimeHostStatusSnapshot | null {
  return (
    peerClients.get(environmentId)?.client.statusOwner?.read() ??
    peerStatusByEnvironmentId.get(environmentId) ??
    null
  )
}

export function getPeerClientForEnvironment(
  environment: StoredWebRuntimeEnvironment,
  options: {
    revision: number
    credential: WebRuntimeCredentialSource
    onVerified: (response: RuntimeHostStatusResponse) => void
  }
): WebRuntimeClient {
  const existing = peerClients.get(environment.id)
  if (existing && existing.revision === options.revision) {
    return existing.client
  }
  existing?.client.close()
  const client = new WebRuntimeClient(getPreferredWebRuntimeConnection(environment), {
    credential: options.credential,
    allowKeyMigration: true,
    status: {
      environmentId: environment.id,
      pairingRevision: options.revision,
      publish: (snapshot) => {
        peerStatusByEnvironmentId.set(environment.id, snapshot)
        for (const listener of peerStatusListeners) {
          listener(snapshot)
        }
      },
      verified: options.onVerified
    }
  })
  peerClients.set(environment.id, { client, revision: options.revision })
  return client
}

/** Closes one other server's socket, e.g. when it is forgotten or made the active one. */
export function closePeerRuntimeClient(environmentId: string): void {
  peerClients.get(environmentId)?.client.close()
  peerClients.delete(environmentId)
  peerStatusByEnvironmentId.delete(environmentId)
}

export function closeAllPeerRuntimeClients(): void {
  // Why safe: deleting the entry being visited is allowed while a Map is iterated.
  for (const environmentId of peerClients.keys()) {
    closePeerRuntimeClient(environmentId)
  }
}
