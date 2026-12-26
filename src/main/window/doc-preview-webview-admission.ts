import type { BrowserWindow } from 'electron'
import { join } from 'node:path'
import { ORCA_BROWSER_GUEST_WEB_PREFERENCES } from '../../shared/browser-guest-web-preferences'
import { DOC_PREVIEW_PARTITION, parseDocPreviewUrl } from '../../shared/doc-preview-scheme'
import { browserManager } from '../browser/browser-manager'
import { revokeDocPreviewGrantsHostedBy } from '../browser/doc-preview-grant-hosts'
import { getDocPreviewGrant } from '../browser/doc-preview-grant-registry'
import { isDocPreviewSession } from '../browser/doc-preview-protocol'

/**
 * Why a separate admission rule: `normalizeBrowserNavigationUrl` answers only for
 * http(s) and `file:`, so `orca-preview://` can only ever attach here — and only
 * on the doc-preview partition, carrying a grant the main process minted for a
 * deliberate user preview action. Web content has no way to reach either.
 */
export function isAdmissibleDocPreviewAttach(partition: string, src: string): boolean {
  if (partition !== DOC_PREVIEW_PARTITION) {
    return false
  }
  const target = parseDocPreviewUrl(src)
  return target !== null && getDocPreviewGrant(target.grantId) !== null
}

/**
 * The fences every guest gets whatever the embedder's markup asked for: no Node, a sandbox, context
 * isolation, and only the preload main pins here — never the app's own bridge.
 */
export function hardenWebviewGuestPreferences(
  webPreferences: Electron.WebPreferences,
  params: Record<string, string>,
  preload: string,
  partition: string
): void {
  delete params.preload
  webPreferences.preload = preload
  // Why: older Electron builds expose preloadURL alongside preload; delete both so the guest can't inherit the main preload bridge.
  delete (webPreferences as Record<string, unknown>).preloadURL
  // Why delete something Electron does not set: 43 does not pass the embedder's
  // additionalArguments down to a guest, so this clears a key that is absent today. Kept as
  // insurance — if that ever changes, the guest would read this app's browser-host id.
  delete webPreferences.additionalArguments
  webPreferences.nodeIntegration = false
  webPreferences.nodeIntegrationInSubFrames = false
  webPreferences.enableBlinkFeatures = ''
  webPreferences.disableBlinkFeatures = ''
  webPreferences.webSecurity = true
  webPreferences.allowRunningInsecureContent = false
  webPreferences.contextIsolation = true
  webPreferences.sandbox = true
  // Why: force the browser guest policy even if host markup omits or misspells a preference.
  Object.assign(webPreferences, ORCA_BROWSER_GUEST_WEB_PREFERENCES)
  // Why: keep the validated partition so isolated sessions use their own storage while other hardening stays intact.
  webPreferences.partition = partition
}

/**
 * A project window's guests: document previews in its hub's panels, and nothing else. It browses
 * nothing and embeds no sides, so every other attach is refused outright. Its grants end with its
 * own document (a reload or close), never with the main window's.
 */
export function installDocPreviewOnlyWebviews(window: BrowserWindow): void {
  const contents = window.webContents
  const hostId = contents.id
  const docPreviewLinkPreload = join(__dirname, 'doc-preview-link-preload.js')
  contents.on('will-attach-webview', (event, webPreferences, params) => {
    const src = typeof params.src === 'string' ? params.src : ''
    const partition = typeof webPreferences.partition === 'string' ? webPreferences.partition : ''
    if (!isAdmissibleDocPreviewAttach(partition, src)) {
      event.preventDefault()
      return
    }
    hardenWebviewGuestPreferences(webPreferences, params, docPreviewLinkPreload, partition)
  })
  contents.on('did-attach-webview', (_event, guest) => {
    if (!isDocPreviewSession(guest.session)) {
      // Unreachable while admission holds; a guest that got here anyway gets nothing.
      guest.close()
      return
    }
    browserManager.attachGuestPolicies(guest, null, { profile: 'workspace-doc', host: contents })
  })
  contents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) {
      revokeDocPreviewGrantsHostedBy(hostId)
    }
  })
  contents.on('destroyed', () => revokeDocPreviewGrantsHostedBy(hostId))
}
