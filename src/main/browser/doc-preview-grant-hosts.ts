import type { DocPreviewFailure, DocPreviewLoadProgress } from '../../shared/doc-preview-scheme'
import {
  getDocPreviewGrant,
  listDocPreviewGrantIds,
  onDocPreviewGrantRevoked,
  revokeDocPreviewGrant
} from './doc-preview-grant-registry'

/** The window that minted a grant: where its read failures go, and whose teardown ends it. */
export type DocPreviewGrantHost = {
  id: number
  send: (channel: string, payload: DocPreviewFailure | DocPreviewLoadProgress) => void
  isDestroyed?: () => boolean
}

/**
 * Why per grant: a project window hosts previews of its own, so "the" window that hears a failure
 * and whose reload clears every grant is no longer one window. A grant minted with no host (a test,
 * an older caller) still falls back to the main window's sink and lifetime.
 */
const hostByGrantId = new Map<string, DocPreviewGrantHost>()

onDocPreviewGrantRevoked((grant) => hostByGrantId.delete(grant.id))

export function recordDocPreviewGrantHost(grantId: string, host: DocPreviewGrantHost): void {
  if (getDocPreviewGrant(grantId)) {
    hostByGrantId.set(grantId, host)
  }
}

/** The live window a grant's failures go to, or null when it has none (or it is gone). */
export function docPreviewGrantHost(grantId: string): DocPreviewGrantHost | null {
  const host = hostByGrantId.get(grantId) ?? null
  return host && !host.isDestroyed?.() ? host : null
}

/**
 * Ends the grants a window minted, plus any whose window is gone or was never named: a reload or
 * teardown leaves no renderer that could release them. Another live window's grants stay live.
 */
export function revokeDocPreviewGrantsHostedBy(hostId: number): void {
  for (const grantId of listDocPreviewGrantIds()) {
    const host = hostByGrantId.get(grantId)
    if (!host || host.id === hostId || host.isDestroyed?.() === true) {
      revokeDocPreviewGrant(grantId)
    }
  }
}
