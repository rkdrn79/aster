import { ipcRenderer } from 'electron'

type RemoteFileAddress = {
  environmentId: string
  worktree: string
  relativePath: string
  expectedEnvironmentPairingRevision?: number
}

export type MediaSaveResult = { canceled: true } | { canceled: false; destinationPath: string }

export type MediaPreviewApi = {
  /** An orca-media URL that streams one video or audio file of a paired runtime, by range reads. */
  remoteUrl: (
    params: RemoteFileAddress
  ) => Promise<{ mediaUrl: string; mimeType: string; size: number }>
  /**
   * An orca-media URL for one PNG, JPEG, GIF or WebP image of a paired runtime, read whole by main
   * (from this Mac's cache when unchanged). `version` (a listing's size and mtime) lets an unchanged
   * cached copy answer with no call to the host; `dimensions` are the last copy's, when known.
   */
  remoteImageUrl: (
    params: RemoteFileAddress & { version?: { size: number; mtime: number } }
  ) => Promise<{
    mediaUrl: string
    mimeType: string
    dimensions: { width: number; height: number } | null
  }>
  /** A whole file of a paired runtime as bytes, through main's parallel, cached read. */
  remoteFileRead: (
    params: RemoteFileAddress & { maxBytes: number }
  ) => Promise<{ bytes: Uint8Array; size: number; mtime: number; ctime?: number }>
  /** Saves a project file to a folder the person picks (the last one used, first ~/Downloads). */
  saveCopy: (params: {
    source:
      | ({ kind: 'remote' } & RemoteFileAddress)
      | { kind: 'local'; filePath: string; access?: unknown }
    suggestedName: string
  }) => Promise<MediaSaveResult>
  /**
   * Gets a project file ready to drag out of the window (a private copy, so the project's own file
   * is never moved) and returns the token `startDrag` begins the native drag from.
   */
  prepareDragFile: (params: {
    source:
      | ({ kind: 'remote' } & RemoteFileAddress)
      | { kind: 'local'; filePath: string; access?: unknown }
    suggestedName: string
  }) => Promise<{ token: string }>
  /**
   * Gets bytes the page made (a picture of the open figure's selection) ready to drag out, as a
   * private file named `suggestedName`; returns the token `startDrag` begins the drag from.
   */
  prepareDragBytes: (params: { bytes: Uint8Array; suggestedName: string }) => Promise<{
    token: string
  }>
  /** Starts the native drag of a prepared file; call it from the drag's `dragstart`. */
  startDrag: (token: string) => void
  /** Saves bytes the page already holds (a picture the editor drew, a chat image). */
  saveBytes: (params: { bytes: Uint8Array; suggestedName: string }) => Promise<MediaSaveResult>
  /** The bytes of an image URL main issued to this window (Copy image). */
  readGrantedImage: (params: {
    mediaUrl: string
  }) => Promise<{ bytes: Uint8Array; mimeType: string }>
  /** Saves the image behind a URL main issued to this window (Save image as). */
  saveGrantedImage: (params: {
    mediaUrl: string
    suggestedName?: string
  }) => Promise<MediaSaveResult>
}

export const mediaPreviewApi: MediaPreviewApi = {
  remoteUrl: (params) => ipcRenderer.invoke('media:remoteUrl', params),
  remoteImageUrl: (params) => ipcRenderer.invoke('media:remoteImageUrl', params),
  remoteFileRead: (params) => ipcRenderer.invoke('media:remoteFileRead', params),
  saveCopy: (params) => ipcRenderer.invoke('media:saveCopy', params),
  prepareDragFile: (params) => ipcRenderer.invoke('media:prepareDragFile', params),
  prepareDragBytes: (params) => ipcRenderer.invoke('media:prepareDragBytes', params),
  startDrag: (token) => ipcRenderer.send('media:startDrag', token),
  saveBytes: (params) => ipcRenderer.invoke('media:saveBytes', params),
  readGrantedImage: (params) => ipcRenderer.invoke('media:readGrantedImage', params),
  saveGrantedImage: (params) => ipcRenderer.invoke('media:saveGrantedImage', params)
}
