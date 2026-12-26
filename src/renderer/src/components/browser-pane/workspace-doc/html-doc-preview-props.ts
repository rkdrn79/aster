import type { BrowserPageConversionOrigin } from '../../../../../shared/browser-workspace-types'
import type { DocPreviewDocumentIdentity } from './doc-preview-document-identity'

/** What a surface hosting the preview without its toolbar can do with the document. */
export type HtmlDocPreviewChromeControls = {
  identity: DocPreviewDocumentIdentity
  /** The document painted; a reload of a document that failed re-mints instead. */
  ready: boolean
  reload: () => void
  /** Drops the grant and mints a new one, as after a server reconnect. */
  hardReload: () => void
  openExternally: () => void
}

export type HtmlDocPreviewProps = {
  previewId: string
  filePath: string
  relativePath: string
  worktreeId: string
  /** Whether this preview is the surface the reader is in, and so may hold the keyboard. */
  holdsGuestFocus?: boolean
  isActive?: boolean
  runtimeEnvironmentId?: string | null
  externalSshTargetId?: string | null
  /** Set when the address bar converted this page; Back returns across it once guest history runs out. */
  convertedFrom?: BrowserPageConversionOrigin | null
  /** Set when Back returned across a conversion to this page; Forward re-crosses it. */
  convertedTo?: BrowserPageConversionOrigin | null
  /** Reads a document on this computer too; the research hub previews local projects' files. */
  allowLocal?: boolean
  /**
   * Stands in for the browser toolbar. The research hub has no room for a second row: it lists
   * these actions in its panel's tab menu instead.
   */
  renderChrome?: (controls: HtmlDocPreviewChromeControls) => React.ReactNode
  /** "Open in editor" for a document too large to preview; a source tab when not given. */
  openSource?: () => void
}
