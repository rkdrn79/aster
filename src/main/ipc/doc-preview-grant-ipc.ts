import { isAbsolute } from 'node:path'
import { ipcMain } from 'electron'
import {
  buildDocPreviewUrl,
  DOC_PREVIEW_AUTHORIZE_DIRECTORY_CHANNEL,
  DOC_PREVIEW_LINK_CLICK_CHANNEL,
  DOC_PREVIEW_MINT_GRANT_CHANNEL,
  DOC_PREVIEW_OPEN_OVERSIZE_CHANNEL,
  DOC_PREVIEW_REVOKE_GRANT_CHANNEL
} from '../../shared/doc-preview-scheme'
import { browserManager } from '../browser/browser-manager'
import { reportDocPreviewLinkClick } from '../browser/doc-preview-guest-policy'
import {
  allowDocPreviewOversizeEntry,
  authorizeDocPreviewDirectory,
  mintDocPreviewGrant,
  revokeDocPreviewGrant,
  type DocPreviewOwner
} from '../browser/doc-preview-grant-registry'
import { isTrustedBrowserRenderer } from './browser-renderer-trust'
import { recordDocPreviewGrantHost } from '../browser/doc-preview-grant-hosts'
import { isResearchProjectWindowRenderer } from '../window/research-page-window'

/**
 * The main window, or a project window: each hosts the hub's document previews in its own panels.
 * A project side is not one; it opens files in the main window.
 */
function isPreviewHostRenderer(sender: Electron.WebContents): boolean {
  return isTrustedBrowserRenderer(sender) || isResearchProjectWindowRenderer(sender)
}

export type DocPreviewGrantRequest = {
  owner: DocPreviewOwner
  /** Directory relative preview URLs resolve against. */
  requestBase: string
  /** Containing directory of the opened document, on the owning host. */
  root: string
  /** Opened document, relative to `requestBase`. */
  entryRelativePath: string
  /** Browser page the reader is opening the document in; main registers the guest under it. */
  browserPageId: string
}

export type DocPreviewGrantResult = { grantId: string; url: string }

function isValidGrantRequest(request: DocPreviewGrantRequest): boolean {
  if (!request.requestBase.trim() || !request.root.trim() || !request.entryRelativePath.trim()) {
    return false
  }
  if (typeof request.browserPageId !== 'string' || !request.browserPageId.trim()) {
    return false
  }
  if (request.owner.kind === 'local') {
    // Why absolute: main resolves every request against this base on its own disk.
    return isAbsolute(request.requestBase) && isAbsolute(request.root)
  }
  if (request.owner.kind === 'ssh') {
    return Boolean(request.owner.connectionId.trim())
  }
  return Boolean(
    request.owner.environmentId.trim() &&
    request.owner.worktreeSelector.trim() &&
    request.owner.worktreeRoot.trim()
  )
}

/**
 * Minting never widens what the renderer can already read: an SSH grant reads
 * through the same provider as `fs:readFile`, and a runtime grant through the
 * same worktree-scoped `files.read` RPC the renderer can call directly.
 */
export function registerDocPreviewGrantHandlers(): void {
  ipcMain.handle(
    DOC_PREVIEW_MINT_GRANT_CHANNEL,
    (event, request: DocPreviewGrantRequest): DocPreviewGrantResult => {
      // Why gate a channel guests cannot reach today: this one hands out filesystem-read
      // authority, so it holds the same sender check its sibling browser channels do rather than
      // relying on guests never gaining an ipcRenderer.
      if (!isPreviewHostRenderer(event.sender)) {
        throw new Error('Untrusted document preview grant request')
      }
      if (!isValidGrantRequest(request)) {
        throw new Error('Invalid document preview grant request')
      }
      // Why the other half of the registry is consulted here: this is where a page first becomes a
      // document page, and the two halves must stay disjoint. Naming a page that already hosts a
      // browsing guest would make one id resolve in both.
      if (browserManager.getGuestWebContentsId(request.browserPageId) !== null) {
        throw new Error('Document preview grant names a browsing page')
      }
      const grant = mintDocPreviewGrant({
        owner: request.owner,
        requestBase: request.requestBase,
        root: request.root,
        entryRelativePath: request.entryRelativePath,
        browserPageId: request.browserPageId
      })
      const host = event.sender
      recordDocPreviewGrantHost(grant.id, {
        id: host.id,
        send: (channel, payload) => host.send(channel, payload),
        isDestroyed: () => host.isDestroyed()
      })
      return {
        grantId: grant.id,
        url: buildDocPreviewUrl(grant.id, grant.entryRelativePath)
      }
    }
  )

  ipcMain.handle(DOC_PREVIEW_REVOKE_GRANT_CHANNEL, (event, grantId: string): boolean =>
    isPreviewHostRenderer(event.sender) ? revokeDocPreviewGrant(grantId) : false
  )

  ipcMain.handle(
    DOC_PREVIEW_AUTHORIZE_DIRECTORY_CHANNEL,
    (event, grantId: unknown, relativePath: unknown): boolean =>
      isPreviewHostRenderer(event.sender) &&
      typeof grantId === 'string' &&
      typeof relativePath === 'string' &&
      authorizeDocPreviewDirectory(grantId, relativePath)
  )

  // Why the reader's window only: lifting the cap is the reader's choice after seeing the size, and
  // it widens nothing a guest could read — only how much of the document it opened may load.
  ipcMain.handle(
    DOC_PREVIEW_OPEN_OVERSIZE_CHANNEL,
    (event, grantId: unknown): boolean =>
      isPreviewHostRenderer(event.sender) &&
      typeof grantId === 'string' &&
      allowDocPreviewOversizeEntry(grantId)
  )

  // Why no trusted-renderer check here: the sender is a preview guest rendering a workspace
  // document, which is exactly the untrusted side. `reportDocPreviewLinkClick` is the gate — a
  // live bound grant and a web URL — and it drops everything else silently.
  ipcMain.on(DOC_PREVIEW_LINK_CLICK_CHANNEL, (event, url: unknown) => {
    if (typeof url === 'string') {
      reportDocPreviewLinkClick(event.sender, url)
    }
  })
}
