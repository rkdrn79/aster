import { classifyRuntimeHostRePair } from '../../../shared/runtime-host-pairing-identity'
import type { WebPairingOffer } from './web-pairing'
import {
  clearStoredWebRuntimeEnvironment,
  keepMigratedPlaceholders,
  normalizeStoredWebRuntimeEnvironment,
  pairingRevision,
  readStoredWebRuntimeEnvironment,
  saveStoredWebRuntimeEnvironment,
  type StoredWebRuntimeEnvironment
} from './web-runtime-environment'

// Several servers on one phone. The single record at `orca.web.runtimeEnvironment.v1` stays the
// ACTIVE server, the one the whole app (workspaces, terminals, chats) is bound to, so every reader
// and every older cached build keeps working. The other paired servers live beside it here. The
// inbox and the mirror form call them through their own sockets; switching the active server
// swaps two records, and nothing else about a pairing changes.

const PEERS_STORAGE_KEY = 'orca.web.runtimeEnvironment.peers.v1'

// Why memory: a session-only pairing's code must not outlive the page, whichever list it sits in.
let sessionPeers: StoredWebRuntimeEnvironment[] = []

const changeListeners = new Set<() => void>()

/** Fires after any change to which servers are paired or which one is active. */
export function onStoredWebRuntimeEnvironmentsChanged(listener: () => void): () => void {
  changeListeners.add(listener)
  return () => {
    changeListeners.delete(listener)
  }
}

function notifyChanged(): void {
  for (const listener of changeListeners) {
    listener()
  }
}

function readPersistedPeers(): StoredWebRuntimeEnvironment[] {
  const raw = window.localStorage.getItem(PEERS_STORAGE_KEY)
  if (!raw) {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    const list =
      typeof parsed === 'object' && parsed !== null && 'environments' in parsed
        ? parsed.environments
        : null
    if (!Array.isArray(list)) {
      return []
    }
    return list.flatMap((entry: StoredWebRuntimeEnvironment) => {
      const normalized = normalizeStoredWebRuntimeEnvironment(entry)
      return normalized ? [normalized] : []
    })
  } catch {
    return []
  }
}

function writePeers(all: readonly StoredWebRuntimeEnvironment[]): void {
  // Why last wins: a re-pair of a server that is also listed here must not leave two records of it.
  const peers = [...new Map(all.map((peer) => [peer.id, peer])).values()]
  sessionPeers = peers.filter((peer) => peer.sessionOnly)
  const persisted = peers.filter((peer) => !peer.sessionOnly)
  if (persisted.length === 0) {
    window.localStorage.removeItem(PEERS_STORAGE_KEY)
    return
  }
  window.localStorage.setItem(PEERS_STORAGE_KEY, JSON.stringify({ v: 1, environments: persisted }))
}

/** The paired servers other than the active one, in the order they were paired. */
export function readStoredWebPeerEnvironments(): StoredWebRuntimeEnvironment[] {
  const activeId = readStoredWebRuntimeEnvironment()?.id
  const seen = new Set<string>(activeId ? [activeId] : [])
  const peers: StoredWebRuntimeEnvironment[] = []
  for (const peer of [...readPersistedPeers(), ...sessionPeers]) {
    if (!seen.has(peer.id)) {
      seen.add(peer.id)
      peers.push(peer)
    }
  }
  return peers
}

/** Every paired server, the active one first. */
export function readAllStoredWebRuntimeEnvironments(): StoredWebRuntimeEnvironment[] {
  const active = readStoredWebRuntimeEnvironment()
  return [...(active ? [active] : []), ...readStoredWebPeerEnvironments()]
}

export function readStoredWebRuntimeEnvironmentById(
  id: string
): StoredWebRuntimeEnvironment | null {
  return readAllStoredWebRuntimeEnvironments().find((environment) => environment.id === id) ?? null
}

/** The paired server a pairing offer names again (same host key), so a re-pair keeps its id. */
export function findStoredWebRuntimeEnvironmentForOffer(
  offer: Pick<WebPairingOffer, 'publicKeyB64' | 'hostDescriptor'>
): StoredWebRuntimeEnvironment | null {
  return (
    readAllStoredWebRuntimeEnvironments().find(
      (environment) =>
        classifyRuntimeHostRePair(
          {
            publicKeys: environment.endpoints.map((endpoint) => endpoint.publicKeyB64),
            pin: environment.hostDescriptor
          },
          offer
        ).kind === 'same-host'
    ) ?? null
  )
}

/**
 * Updates a non-active server's record in place (its runtime id after an answer, its key after a
 * device key replaced the code). A stale tab never rolls back another tab's re-pair.
 */
export function updateStoredWebPeerEnvironment(environment: StoredWebRuntimeEnvironment): boolean {
  const peers = readStoredWebPeerEnvironments()
  const index = peers.findIndex((peer) => peer.id === environment.id)
  if (index === -1) {
    return false
  }
  const stored = peers[index]
  if (pairingRevision(stored) > pairingRevision(environment)) {
    return false
  }
  const next = [...peers]
  next[index] = keepMigratedPlaceholders(environment, stored)
  writePeers(next)
  return true
}

/**
 * Pairs a server. With `activate` (the default) it becomes the active one and any other active
 * server moves to the others. Without it, a server that is new to this phone joins the others and
 * the active one stays, so the app does not change under the person's hands. A server already
 * paired (same id) is replaced in place wherever it is, and an empty phone always makes it active.
 */
export function addStoredWebRuntimeEnvironment(
  next: StoredWebRuntimeEnvironment,
  options: { activate?: boolean } = {}
): { active: boolean } {
  const active = readStoredWebRuntimeEnvironment()
  const peers = readStoredWebPeerEnvironments()
  const replacesActive = active?.id === next.id
  const activate = options.activate !== false || !active || replacesActive
  if (activate) {
    const others = peers.filter((peer) => peer.id !== next.id)
    // Why first: if storage is full, the active record must still be the one that was working.
    writePeers(active && !replacesActive ? [...others, active] : others)
    saveStoredWebRuntimeEnvironment(next)
  } else {
    writePeers([...peers.filter((peer) => peer.id !== next.id), next])
  }
  notifyChanged()
  return { active: activate }
}

/** Makes a paired server the active one; the active one becomes one of the others. */
export function activateStoredWebRuntimeEnvironment(
  id: string
): StoredWebRuntimeEnvironment | null {
  const active = readStoredWebRuntimeEnvironment()
  if (active?.id === id) {
    return active
  }
  const peers = readStoredWebPeerEnvironments()
  const chosen = peers.find((peer) => peer.id === id)
  if (!chosen) {
    return null
  }
  writePeers([...peers.filter((peer) => peer.id !== id), ...(active ? [active] : [])])
  saveStoredWebRuntimeEnvironment(chosen)
  notifyChanged()
  return chosen
}

/**
 * Forgets one paired server. Forgetting the active one promotes the first of the others, so the
 * phone keeps a server to talk to; with none left the pairing screen comes back on reload.
 */
export function removeStoredWebRuntimeEnvironment(id: string): StoredWebRuntimeEnvironment | null {
  const active = readStoredWebRuntimeEnvironment()
  const peers = readStoredWebPeerEnvironments()
  if (active?.id !== id) {
    writePeers(peers.filter((peer) => peer.id !== id))
    notifyChanged()
    return active
  }
  const [promoted, ...rest] = peers
  writePeers(rest)
  if (promoted) {
    saveStoredWebRuntimeEnvironment(promoted)
  } else {
    clearStoredWebRuntimeEnvironment()
  }
  notifyChanged()
  return promoted ?? null
}

/**
 * Boot repair: with no active server (its pairing was forgotten or revoked) but others paired,
 * the first of them becomes the active one, so the phone is not left on the pairing screen.
 */
export function ensureActiveWebRuntimeEnvironment(): StoredWebRuntimeEnvironment | null {
  const active = readStoredWebRuntimeEnvironment()
  if (active) {
    return active
  }
  const [first] = readStoredWebPeerEnvironments()
  return first ? activateStoredWebRuntimeEnvironment(first.id) : null
}
