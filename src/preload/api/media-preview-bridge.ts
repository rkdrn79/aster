import { ipcRenderer } from 'electron'

export type MediaPreviewApi = {
  /** An orca-media URL that streams one video or audio file of a paired runtime, by range reads. */
  remoteUrl: (params: {
    environmentId: string
    worktree: string
    relativePath: string
    expectedEnvironmentPairingRevision?: number
  }) => Promise<{ mediaUrl: string; mimeType: string; size: number }>
}

export const mediaPreviewApi: MediaPreviewApi = {
  remoteUrl: (params) => ipcRenderer.invoke('media:remoteUrl', params)
}
