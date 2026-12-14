import type { ResearchMirrorConnection } from '../../../shared/research/research-mirror'

/**
 * This server's own relay, as mirrors need it: the URL it joined, and the mirror-only credentials
 * it hands another of the person's servers. Only orcad joins a relay, so the desktop sets none.
 */
export type ResearchMirrorPeerAccess = {
  /** The person's relay URL this server joined, or null when its relay (phone access) is off. */
  relayUrl(): string | null
  mintMirrorPeer(name: string): { deviceId: string; connection: ResearchMirrorConnection }
  revokeMirrorPeer(deviceId: string): boolean
}

let access: ResearchMirrorPeerAccess | null = null

export function setResearchMirrorPeerAccess(next: ResearchMirrorPeerAccess | null): void {
  access = next
}

export function researchMirrorPeerAccess(): ResearchMirrorPeerAccess | null {
  return access
}

/**
 * True when `endpoint` is a socket on the very relay `relayUrl` names: same scheme, host, path
 * and key. A mirror never dials a relay other than the person's own.
 */
export function isOnSameRelay(endpoint: string, relayUrl: string | null): boolean {
  if (!relayUrl) {
    return false
  }
  try {
    const a = new URL(endpoint)
    const b = new URL(relayUrl)
    return (
      a.protocol === b.protocol &&
      a.host === b.host &&
      a.pathname === b.pathname &&
      a.searchParams.get('key') === b.searchParams.get('key') &&
      a.searchParams.get('role') === 'client'
    )
  } catch {
    return false
  }
}
