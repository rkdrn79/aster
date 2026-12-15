import type {
  RuntimeHostStatusSnapshot,
  RuntimeHostStatusResponse
} from '../../../../shared/runtime-host-status'
import type { ZcodePlanSite } from '../../../../shared/zcode-plan-sites'
import type { WorktreeVisibilityDefaults } from '../../../../shared/global-settings-types'
import { RuntimeRpcCallQueuePool } from '../../../../shared/runtime-rpc-call-queue'
import type { RuntimeRpcResponse } from '../../../../shared/runtime-rpc-envelope'
import type { Worktree } from '../../../../shared/worktree/types'
import { WebRuntimeClient } from '../web-runtime-client'
import {
  clearStoredWebRuntimeEnvironment,
  getPreferredWebRuntimeConnection,
  readStoredWebRuntimeEnvironment,
  replaceStoredTokenWithDeviceKey,
  updateStoredEnvironmentRuntimeId,
  withDeviceKeyPlaceholder
} from '../web-runtime-environment'
import {
  readStoredWebPeerEnvironments,
  removeStoredWebRuntimeEnvironment,
  updateStoredWebPeerEnvironment
} from '../web-runtime-peer-environments'
import { webRuntimeCredentialFor } from './web-runtime-credentials'
import { getPeerClientForEnvironment } from './web-runtime-peer-clients'
import {
  manuallyDisconnectedEnvironmentIds,
  manuallyDisconnectedResponse
} from './web-runtime-manual-disconnect'

export { manuallyDisconnectedEnvironmentIds, manuallyDisconnectedResponse }
import type { StoredWebRuntimeEnvironment } from '../web-runtime-environment'
import { PRODUCT_NAME } from '../../../../shared/product-brand'

export const webRuntimeState: {
  activeEnvironment: StoredWebRuntimeEnvironment | null
  zcodePlanSiteRuntimeOwner: string | null
  zcodePlanSiteRuntimeValue: ZcodePlanSite | null
  worktreeVisibilityDefaultsRuntimeEnvironmentId: string | null
  worktreeVisibilityDefaultsRuntimeValue: WorktreeVisibilityDefaults | null
  activeClient: WebRuntimeClient | null
  activeClientEnvironmentId: string | null
  cachedWorktrees: { loadedAt: number; worktrees: Worktree[] } | null
  cachedDetectedWorktrees: { loadedAt: number; worktrees: Worktree[] } | null
} = {
  activeEnvironment: readStoredWebRuntimeEnvironment(),
  zcodePlanSiteRuntimeOwner: null,
  zcodePlanSiteRuntimeValue: null,
  worktreeVisibilityDefaultsRuntimeEnvironmentId: null,
  worktreeVisibilityDefaultsRuntimeValue: null,
  activeClient: null,
  activeClientEnvironmentId: null,
  cachedWorktrees: null,
  cachedDetectedWorktrees: null
}

const statusListeners = new Set<(snapshot: RuntimeHostStatusSnapshot) => void>()
export function subscribeWebRuntimeStatus(
  callback: (snapshot: RuntimeHostStatusSnapshot) => void
): () => void {
  statusListeners.add(callback)
  return () => {
    statusListeners.delete(callback)
  }
}
export function readWebRuntimeStatusSnapshots(): RuntimeHostStatusSnapshot[] {
  const snapshot = webRuntimeState.activeClient?.statusOwner?.read()
  return snapshot ? [snapshot] : []
}
export async function observeWebRuntimeStatus(
  selector: string,
  timeoutMs?: number
): Promise<RuntimeHostStatusResponse> {
  const environment = resolveEnvironment(selector)
  if (manuallyDisconnectedEnvironmentIds.has(environment.id)) {
    return manuallyDisconnectedResponse(environment)
  }
  const existing = webRuntimeState.activeClient?.statusOwner
  if (existing) {
    return existing.refresh({ timeoutMs, observeOnly: true })
  }
  const transient = new WebRuntimeClient(getPreferredWebRuntimeConnection(environment), {
    reconnect: false,
    credential: credentialFor(environment)
  })
  try {
    return (await transient.call('status.get', undefined, {
      timeoutMs
    })) as RuntimeHostStatusResponse
  } finally {
    transient.close()
  }
}

export const runtimeCallQueuePool = new RuntimeRpcCallQueuePool()

export function invalidateRuntimeWorktreeCaches(): void {
  webRuntimeState.cachedWorktrees = null
  webRuntimeState.cachedDetectedWorktrees = null
}

export function getClientForEnvironment(
  environment: StoredWebRuntimeEnvironment
): WebRuntimeClient {
  if (manuallyDisconnectedEnvironmentIds.has(environment.id)) {
    throw new Error('runtime_manually_disconnected')
  }
  // Why: a request captured before a re-pair must not reopen a client with the replaced token.
  if (!isCurrentPairing(environment)) {
    throw new Error(PAIRING_CHANGED_MESSAGE)
  }
  if (!isActiveEnvironmentId(environment.id)) {
    return getPeerClientForEnvironment(environment, {
      revision: pairingRevisionOf(environment),
      credential: credentialFor(environment),
      onVerified: (response) => updateEnvironmentFromResponse(environment, response)
    })
  }
  if (
    !webRuntimeState.activeClient ||
    webRuntimeState.activeClientEnvironmentId !== environment.id
  ) {
    webRuntimeState.activeClient?.close()
    webRuntimeState.activeClient = new WebRuntimeClient(
      getPreferredWebRuntimeConnection(environment),
      {
        credential: credentialFor(environment),
        allowKeyMigration: true,
        status: {
          environmentId: environment.id,
          pairingRevision: environment.pairingRevision ?? environment.createdAt,
          publish: (snapshot) => {
            for (const listener of statusListeners) {
              listener(snapshot)
            }
          },
          verified: (response) => updateEnvironmentFromResponse(environment, response)
        }
      }
    )
    webRuntimeState.activeClientEnvironmentId = environment.id
  }
  return webRuntimeState.activeClient
}

function isActiveEnvironmentId(environmentId: string): boolean {
  return (
    (webRuntimeState.activeEnvironment ?? readStoredWebRuntimeEnvironment())?.id === environmentId
  )
}

function credentialFor(environment: StoredWebRuntimeEnvironment) {
  return webRuntimeCredentialFor(environment, {
    forgetStoredToken: (deviceId) => {
      if (!isActiveEnvironmentId(environment.id)) {
        const peer = readStoredWebPeerEnvironments().find((entry) => entry.id === environment.id)
        if (peer && pairingRevisionOf(peer) === pairingRevisionOf(environment)) {
          updateStoredWebPeerEnvironment(withDeviceKeyPlaceholder(peer, deviceId))
        }
        return
      }
      if (isActivePairing(environment) && webRuntimeState.activeEnvironment) {
        webRuntimeState.activeEnvironment = replaceStoredTokenWithDeviceKey(
          webRuntimeState.activeEnvironment,
          deviceId
        )
      }
    },
    // Why not close clients here: the transport is mid-verdict and moves itself to auth-failed.
    forgetPairing: () => {
      if (!isActiveEnvironmentId(environment.id)) {
        if (isCurrentPairing(environment)) {
          removeStoredWebRuntimeEnvironment(environment.id)
        }
        return
      }
      if (isActivePairing(environment)) {
        clearStoredWebRuntimeEnvironment()
        webRuntimeState.activeEnvironment = null
      }
    }
  })
}

export function closeActiveRuntimeClients(): void {
  webRuntimeState.activeClient?.close()
  webRuntimeState.activeClient = null
  webRuntimeState.activeClientEnvironmentId = null
  invalidateRuntimeWorktreeCaches()
}

export function disconnectActiveRuntimeEnvironment(): void {
  closeActiveRuntimeClients()
}

export function removeActiveRuntimeEnvironment(): void {
  disconnectActiveRuntimeEnvironment()
  clearStoredWebRuntimeEnvironment()
  webRuntimeState.activeEnvironment = null
}

export function resolveEnvironment(selector: string): StoredWebRuntimeEnvironment {
  const environment = requireActiveEnvironment()
  if (selector === environment.id || selector === environment.name || selector === 'active') {
    return environment
  }
  if (environment.compatibleEnvironmentIds?.includes(selector)) {
    return environment
  }
  // Why only by id: another paired server is addressed by the id the phone's own list gives it,
  // never by a name that two servers could share.
  const peer = readStoredWebPeerEnvironments().find((entry) => entry.id === selector)
  if (peer) {
    return peer
  }
  throw new Error(`Unknown ${PRODUCT_NAME} runtime environment: ${selector}`)
}

export function requireActiveEnvironment(): StoredWebRuntimeEnvironment {
  webRuntimeState.activeEnvironment =
    webRuntimeState.activeEnvironment ?? readStoredWebRuntimeEnvironment()
  if (!webRuntimeState.activeEnvironment) {
    throw new Error(`Pair this web client with an ${PRODUCT_NAME} server first.`)
  }
  return webRuntimeState.activeEnvironment
}

export function requireActiveEnvironmentOrNull(): StoredWebRuntimeEnvironment | null {
  webRuntimeState.activeEnvironment =
    webRuntimeState.activeEnvironment ?? readStoredWebRuntimeEnvironment()
  return webRuntimeState.activeEnvironment
}

const PAIRING_CHANGED_MESSAGE = `The paired ${PRODUCT_NAME} server changed while the request was in progress.`

export function assertActiveEnvironment(environmentId: string): void {
  if (requireActiveEnvironment().id !== environmentId) {
    throw new Error(PAIRING_CHANGED_MESSAGE)
  }
}

function pairingRevisionOf(environment: StoredWebRuntimeEnvironment): number {
  return environment.pairingRevision ?? environment.createdAt
}

/** Re-pairing the same server keeps its id, so only the revision tells the pairings apart. */
function isActivePairing(environment: StoredWebRuntimeEnvironment): boolean {
  const active = webRuntimeState.activeEnvironment
  return (
    active?.id === environment.id && pairingRevisionOf(active) === pairingRevisionOf(environment)
  )
}

/** The active pairing, or one of the other paired servers' current pairing. */
function isCurrentPairing(environment: StoredWebRuntimeEnvironment): boolean {
  if (isActivePairing(environment)) {
    return true
  }
  return readStoredWebPeerEnvironments().some(
    (peer) =>
      peer.id === environment.id && pairingRevisionOf(peer) === pairingRevisionOf(environment)
  )
}

export function updateEnvironmentFromResponse(
  environment: StoredWebRuntimeEnvironment,
  response: RuntimeRpcResponse<unknown>
): void {
  const active = webRuntimeState.activeEnvironment
  const runtimeId = response.ok ? response._meta.runtimeId : (response._meta?.runtimeId ?? null)
  if (!active || !isActivePairing(environment)) {
    // Why: another paired server's answer teaches us its runtime id, as the active one's does.
    const peer = readStoredWebPeerEnvironments().find((entry) => entry.id === environment.id)
    if (peer && pairingRevisionOf(peer) === pairingRevisionOf(environment)) {
      updateStoredWebPeerEnvironment({
        ...peer,
        runtimeId,
        updatedAt: Date.now(),
        lastUsedAt: Date.now()
      })
    }
    return
  }
  const pairedDeviceId =
    response.ok &&
    typeof response.result === 'object' &&
    response.result !== null &&
    typeof (response.result as { pairedDeviceId?: unknown }).pairedDeviceId === 'string'
      ? (response.result as { pairedDeviceId: string }).pairedDeviceId
      : undefined
  // Why the active record: the captured one may predate another reply's update of this pairing.
  webRuntimeState.activeEnvironment = updateStoredEnvironmentRuntimeId(
    active,
    runtimeId,
    pairedDeviceId
  )
}
