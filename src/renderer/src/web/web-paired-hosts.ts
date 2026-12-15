import { translate } from '@/i18n/i18n'
import { RuntimeRpcCallError, unwrapRuntimeRpcResult } from '@/runtime/runtime-rpc-result'
import { maskEndpointSecrets } from '../../../shared/endpoint-display'
import type { RuntimeHostStatusSnapshot } from '../../../shared/runtime-host-status'
import { encodePairingOffer } from '../../../shared/pairing'
import { callEnvironmentEnvelope } from './preload-api/web-runtime-calls'
import { parseWebPairingInput } from './web-pairing'
import { verifyPairingLink } from './preload-api/web-runtime-pairing-verify'
import {
  closeActiveRuntimeClients,
  getClientForEnvironment,
  manuallyDisconnectedEnvironmentIds,
  subscribeWebRuntimeStatus,
  webRuntimeState
} from './preload-api/web-runtime-session'
import {
  closeAllPeerRuntimeClients,
  closePeerRuntimeClient,
  readPeerRuntimeStatusSnapshot,
  subscribePeerRuntimeStatus
} from './preload-api/web-runtime-peer-clients'
import {
  createStoredWebRuntimeEnvironment,
  DEFAULT_WEB_RUNTIME_ENVIRONMENT_NAME,
  isMixedContentWebSocket
} from './web-runtime-environment'
import {
  activateStoredWebRuntimeEnvironment,
  addStoredWebRuntimeEnvironment,
  findStoredWebRuntimeEnvironmentForOffer,
  onStoredWebRuntimeEnvironmentsChanged,
  readAllStoredWebRuntimeEnvironments,
  removeStoredWebRuntimeEnvironment
} from './web-runtime-peer-environments'
import { rememberWebPairingOffer } from './web-home-screen-pairing'

// The phone's view of every server it is paired with. The app itself (workspaces, terminals,
// chats) is bound to the active server; the inbox and the mirror form reach any of them through
// `callPairedHost`, each over its own socket, so one server being down never blocks another.

/** What the phone says about its link to one server. `revoked`: the server forgot this phone. */
export type PairedHostConnection = 'connected' | 'connecting' | 'offline' | 'revoked'

export type PairedHost = {
  id: string
  name: string
  /** The host part of where the phone dials; a relay URL's key never reaches the screen. */
  endpoint: string | null
  active: boolean
}

function endpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).host || maskEndpointSecrets(endpoint)
  } catch {
    return maskEndpointSecrets(endpoint)
  }
}

/** Every paired server, the active one first. */
export function listPairedHosts(): PairedHost[] {
  const activeId = readAllStoredWebRuntimeEnvironments()[0]?.id
  return readAllStoredWebRuntimeEnvironments().map((environment) => {
    const endpoint = environment.endpoints[0]?.endpoint ?? null
    return {
      id: environment.id,
      name: environment.name,
      endpoint: endpoint ? endpointHost(endpoint) : null,
      active: environment.id === activeId
    }
  })
}

/** Fires when a server is paired, forgotten or made the active one. */
export const subscribePairedHostList = onStoredWebRuntimeEnvironmentsChanged

/** The server could not be reached: no answer, a dropped socket, or the person disconnected it. */
export class PairedHostUnreachableError extends Error {
  readonly code = 'host_unreachable'
  constructor(
    readonly hostId: string,
    cause: unknown
  ) {
    super(
      translate('research.hostRecords.offline', 'Server not connected') +
        (cause instanceof Error && cause.message ? ` (${cause.message})` : '')
    )
    this.name = 'PairedHostUnreachableError'
  }
}

// The codes a call gets when the server never saw it (research-host-records.ts has the same set).
const UNREACHABLE_CODES = new Set([
  'remote_runtime_unavailable',
  'runtime_unavailable',
  'runtime_manually_disconnected',
  'runtime_timeout',
  'runtime_environment_changed'
])

export function isPairedHostUnreachable(cause: unknown): boolean {
  return (
    cause instanceof PairedHostUnreachableError ||
    (cause instanceof RuntimeRpcCallError && UNREACHABLE_CODES.has(cause.code))
  )
}

/**
 * One RPC to a paired server by its id. A refusal by the server throws `RuntimeRpcCallError`
 * (its `code` says why, e.g. `method_not_found` or `research_record_changed`); no answer at all
 * throws `PairedHostUnreachableError`.
 */
export async function callPairedHost<TResult>(
  hostId: string,
  method: string,
  params?: unknown,
  options: { timeoutMs?: number } = {}
): Promise<TResult> {
  let response
  try {
    response = await callEnvironmentEnvelope<TResult>(hostId, method, params, options.timeoutMs)
  } catch (cause) {
    throw new PairedHostUnreachableError(hostId, cause)
  }
  try {
    return unwrapRuntimeRpcResult<TResult>(response)
  } catch (cause) {
    if (isPairedHostUnreachable(cause)) {
      throw new PairedHostUnreachableError(hostId, cause)
    }
    throw cause
  }
}

/** What a status snapshot says about the link, in the four words the phone uses. */
export function pairedHostConnectionFromSnapshot(
  snapshot: RuntimeHostStatusSnapshot | null
): PairedHostConnection {
  if (!snapshot || snapshot.retired) {
    return 'connecting'
  }
  if (snapshot.verification === 'blocked') {
    return snapshot.blockedReason === 'access-revoked' ? 'revoked' : 'offline'
  }
  if (snapshot.verification === 'verified' && snapshot.transport === 'ready') {
    return 'connected'
  }
  if (snapshot.verification === 'unavailable' || snapshot.transport === 'disconnected') {
    return 'offline'
  }
  return 'connecting'
}

/** The active server's snapshot, or another paired server's; null before either was asked. */
function readStatusSnapshotFor(hostId: string): RuntimeHostStatusSnapshot | null {
  return webRuntimeState.activeClientEnvironmentId === hostId
    ? (webRuntimeState.activeClient?.statusOwner?.read() ?? null)
    : readPeerRuntimeStatusSnapshot(hostId)
}

export function readPairedHostConnection(hostId: string): PairedHostConnection {
  if (manuallyDisconnectedEnvironmentIds.has(hostId)) {
    return 'offline'
  }
  return pairedHostConnectionFromSnapshot(readStatusSnapshotFor(hostId))
}

/** Fires with a server's id whenever its link state may have changed. */
export function subscribePairedHostConnections(listener: (hostId: string) => void): () => void {
  const stopActive = subscribeWebRuntimeStatus((snapshot) => listener(snapshot.environmentId))
  const stopPeers = subscribePeerRuntimeStatus((snapshot) => listener(snapshot.environmentId))
  return () => {
    stopActive()
    stopPeers()
  }
}

/** Opens a server's socket now, so its link state is known before anything is asked of it. */
export function connectPairedHost(hostId: string): void {
  const environment = readAllStoredWebRuntimeEnvironments().find((entry) => entry.id === hostId)
  if (!environment || manuallyDisconnectedEnvironmentIds.has(hostId)) {
    return
  }
  try {
    getClientForEnvironment(environment)
  } catch {
    // The pairing changed under us; the next list read shows the current one.
  }
}

/** A name no other paired server has, so two servers never read the same in a list. */
export function distinctHostName(wanted: string, ownId: string | null): string {
  const base = wanted.trim() || DEFAULT_WEB_RUNTIME_ENVIRONMENT_NAME
  const taken = new Set(
    readAllStoredWebRuntimeEnvironments()
      .filter((environment) => environment.id !== ownId)
      .map((environment) => environment.name.trim().toLowerCase())
  )
  if (!taken.has(base.toLowerCase())) {
    return base
  }
  for (let n = 2; ; n += 1) {
    const candidate = `${base} ${n}`
    if (!taken.has(candidate.toLowerCase())) {
      return candidate
    }
  }
}

export type AddPairedHostResult =
  | {
      ok: true
      host: PairedHost
      alreadyPaired: boolean
      /** The active server's pairing changed, so the app has to reload onto it. */
      reloadNeeded: boolean
    }
  | { ok: false; message: string }

/**
 * Pairs one more server from its pairing link; every server already paired stays, and the active
 * one stays active. A link for a server this phone already has re-pairs that one in place.
 */
export async function addPairedHost(input: {
  name: string
  pairingCode: string
  allowLoopback?: boolean
}): Promise<AddPairedHostResult> {
  // Why parsed here: the form takes the link the desktop shows (a web client link, an aster://
  // link or a bare code), and the verifier below reads only the last two.
  const typed = parseWebPairingInput(input.pairingCode)
  let pairingCode: string | null = null
  try {
    pairingCode = typed ? encodePairingOffer(typed) : null
  } catch {
    pairingCode = null
  }
  if (!pairingCode) {
    return {
      ok: false,
      message: translate(
        'web.phoneHosts.invalidLink',
        'This is not an Aster pairing link. Copy it again from the desktop.'
      )
    }
  }
  const verified = await verifyPairingLink({ pairingCode, allowLoopback: input.allowLoopback })
  if (!verified.ok) {
    return { ok: false, message: verified.message }
  }
  const { offer, runtimeStatus, usesSshTunnel } = verified
  if (offer.scope === 'mobile' || runtimeStatus.deviceScope === 'mobile') {
    return {
      ok: false,
      message: translate(
        'auto.web.WebConnect.mobileScopeRejected',
        'This QR code grants limited (mobile) access. To use the full web app, open the browser access link from Settings → Runtime Environments → Share this Aster server → New Link.'
      )
    }
  }
  if (isMixedContentWebSocket(offer.endpoint)) {
    return {
      ok: false,
      message: translate(
        'web.phoneHosts.mixedContent',
        'This page cannot connect to a plain ws:// server. Pair with a wss:// link.'
      )
    }
  }
  const previous = findStoredWebRuntimeEnvironmentForOffer(offer)
  const environment = {
    ...createStoredWebRuntimeEnvironment({
      name: distinctHostName(
        input.name.trim() || previous?.name || runtimeStatus.machineName?.trim() || '',
        previous?.id ?? null
      ),
      offer,
      previousEnvironment: previous,
      ...(usesSshTunnel ? { connectionDependency: 'ssh-tunnel' as const } : {})
    }),
    ...(runtimeStatus.pairedDeviceId ? { pairedDeviceId: runtimeStatus.pairedDeviceId } : {}),
    runtimeId: runtimeStatus.runtimeId,
    lastUsedAt: Date.now()
  }
  // Why before saving: saving tells the inbox to read this server at once, and that read must open
  // the new pairing's connection, not be cut off by closing the old one afterwards.
  manuallyDisconnectedEnvironmentIds.delete(environment.id)
  closePeerRuntimeClient(environment.id)
  let activated: boolean
  try {
    activated = addStoredWebRuntimeEnvironment(environment, { activate: false }).active
  } catch {
    return {
      ok: false,
      message: translate(
        'auto.web.webPreloadApi.remotePairingSaveFailed',
        'Aster verified the host but could not save it. Check browser storage and try again.'
      )
    }
  }
  rememberWebPairingOffer(offer)
  if (activated) {
    // Why: the active server's pairing changed (or there was none), so the app must reload.
    closeActiveRuntimeClients()
    webRuntimeState.activeEnvironment = environment
  }
  return {
    ok: true,
    host: {
      id: environment.id,
      name: environment.name,
      endpoint: endpointHost(offer.endpoint),
      active: activated
    },
    alreadyPaired: previous !== null,
    reloadNeeded: activated
  }
}

/**
 * Makes a paired server the active one. The whole app is bound to the active server, so the page
 * reloads onto it; `afterReload` is where the caller keeps what it wanted to open there.
 */
export function switchActivePairedHost(hostId: string, reload: () => void): boolean {
  if (!activateStoredWebRuntimeEnvironment(hostId)) {
    return false
  }
  closeActiveRuntimeClients()
  closeAllPeerRuntimeClients()
  webRuntimeState.activeEnvironment = null
  reload()
  return true
}

/** Forgets one paired server on this phone; the server keeps listing the phone until revoked there. */
export function forgetPairedHost(hostId: string, reload: () => void): void {
  const wasActive = readAllStoredWebRuntimeEnvironments()[0]?.id === hostId
  removeStoredWebRuntimeEnvironment(hostId)
  manuallyDisconnectedEnvironmentIds.delete(hostId)
  if (wasActive) {
    closeActiveRuntimeClients()
    closeAllPeerRuntimeClients()
    webRuntimeState.activeEnvironment = null
    reload()
    return
  }
  closePeerRuntimeClient(hostId)
}
