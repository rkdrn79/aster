import type { RuntimeClientTarget } from '../../../shared/runtime-client-target'
import type { LocalFileAccess } from '../../../shared/local-file-access'
import type { LargeFileInfo } from '../../../shared/large-file-guard'

export type RuntimeReadableFileContent = {
  mediaUrl?: string
  content: string
  isBinary: boolean
  isImage?: boolean
  mimeType?: string
  fileIdentity?: string
  /** Set when the file is past the Editor's size guard: not read (`ask`, `refused`) or read on request (`allowed`). */
  largeFile?: LargeFileInfo
}

export type RuntimeFileReadArgs = {
  /** The file owner's transport; never the focused server. */
  target: RuntimeClientTarget
  filePath: string
  relativePath?: string
  worktreeId?: string
  connectionId?: string
  expectedExternalSshTargetId?: string
  includeLocalLogMetadata?: boolean
  /** File access of the local fallback read; remote reads stay root-relative. */
  access?: LocalFileAccess
  /** Host grant for a runtime file outside every workspace (see OpenFile.terminalArtifactGrantId). */
  terminalArtifactGrantId?: string
  /** Set by readers that render the bytes: page a remote PDF/image too large for one reply. */
  pageOversizedBinary?: boolean
  /** Set by the Editor: look at the size first and hold back a text file past the guard unless `allowed`. */
  largeFileGate?: 'ask' | 'allowed'
  /** Set by the editor: a remote video or audio file comes back as a streaming `mediaUrl`, not bytes. */
  streamMedia?: boolean
}

export type RuntimeFileOperationArgs = {
  /** The worktree owner's transport; never the focused server. */
  target: RuntimeClientTarget
  worktreeId: string | null | undefined
  worktreePath: string | null | undefined
  connectionId?: string
  expectedExecutionHostId?: 'local' | `ssh:${string}`
  expectedSshTargetId?: string
  expectedSshConnectionGeneration?: number
  expectedExternalSshTargetId?: string
}

export type RuntimeFileDownloadResult =
  | { canceled: true }
  | { canceled: false; destinationPath: string }
