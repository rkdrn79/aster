import type { RuntimeFilePreviewResult, RuntimeFileReadResult } from '../../../shared/runtime-types'
import { callRuntimeRpc } from './runtime-rpc-client'
import { RuntimeRpcCallError } from './runtime-rpc-result'
import type {
  RuntimeFileOperationArgs,
  RuntimeFileReadArgs,
  RuntimeReadableFileContent
} from './runtime-file-client-types'
import {
  assertExternalSshReadOwnership,
  canReadRelativeRuntimeFile,
  getRemoteFileArgs,
  hasRemoteRuntimeOwner
} from './runtime-file-routing'
import { toRuntimeWorktreeSelector } from './runtime-worktree-selector'
import { chatScratchFileAddress } from './runtime-chat-scratch-file-address'
import { isAgentSessionAttachmentStorePath } from '../../../shared/agent-session-attachments'
import type { LocalFileAccess } from '../../../shared/local-file-access'
import { readRuntimeTerminalArtifactContent } from './runtime-terminal-artifact-read'
import {
  pagedTextFileResult,
  pinRemoteFileAddress,
  previewableBinaryMimeType,
  readRemoteFileInChunks,
  readRemoteFilePreview
} from './runtime-paged-file-read'
import { PRODUCT_NAME } from '../../../shared/product-brand'
import { remoteMediaFileContent } from './runtime-media-url'
import { largeFileInfo } from '../../../shared/large-file-guard'
import { statRemoteRuntimeFile } from './runtime-file-range-client'

// Why local only: an SSH read is the remote host's to check, and its relay never sees this field.
export function localAccess(
  connectionId: string | undefined,
  access: LocalFileAccess | undefined
): { access?: LocalFileAccess } {
  return access && !connectionId ? { access } : {}
}

export async function readRuntimeFileContent({
  target,
  filePath,
  relativePath,
  worktreeId,
  connectionId,
  expectedExternalSshTargetId,
  includeLocalLogMetadata,
  access,
  terminalArtifactGrantId,
  pageOversizedBinary,
  streamMedia,
  largeFileGate
}: RuntimeFileReadArgs): Promise<RuntimeReadableFileContent> {
  assertExternalSshReadOwnership(target, connectionId, expectedExternalSshTargetId)
  if (target.kind !== 'environment' || !worktreeId) {
    // Why a stat first: a read brings the whole file into the window, which is what the guard avoids.
    const held =
      largeFileGate && !previewableBinaryMimeType(filePath)
        ? largeFileInfo(
            (
              await window.api.fs.stat({
                filePath,
                connectionId,
                ...localAccess(connectionId, access)
              })
            ).size,
            largeFileGate === 'allowed'
          )
        : null
    if (held && held.state !== 'allowed') {
      return { content: '', isBinary: false, largeFile: held }
    }
    const content = await window.api.fs.readFile({
      filePath,
      connectionId,
      includeLocalLogMetadata,
      ...localAccess(connectionId, access)
    })
    return held ? { ...content, largeFile: held } : content
  }
  if (terminalArtifactGrantId) {
    return readRuntimeTerminalArtifactContent({
      target,
      worktreeId,
      absolutePath: filePath,
      grantId: terminalArtifactGrantId
    })
  }
  // A workspace path first; a chat's scratch file is the absolute path no workspace contains.
  const scratch = canReadRelativeRuntimeFile(relativePath) ? null : chatScratchFileAddress(filePath)
  const readPath = scratch?.relativePath ?? relativePath
  if (!canReadRelativeRuntimeFile(readPath)) {
    throw new Error('Remote file is outside the owning runtime worktree')
  }

  const remote = pinRemoteFileAddress({
    target,
    worktree: scratch?.worktreeSelector ?? toRuntimeWorktreeSelector(worktreeId),
    relativePath: readPath
  })
  const streamed = streamMedia ? await remoteMediaFileContent(remote) : null
  if (streamed) {
    return streamed
  }
  // Why: files.read refuses every raster image and PDF with 'binary_file', so asking it first only
  // cost a round trip before the preview read that follows. An SVG is text and keeps files.read.
  const binaryType = previewableBinaryMimeType(readPath)
  if (binaryType && binaryType !== 'image/svg+xml') {
    return readRemoteFilePreview(remote, { pageOversized: pageOversizedBinary === true })
  }
  let result: RuntimeFileReadResult
  try {
    result = await callRuntimeRpc<RuntimeFileReadResult>(
      target,
      'files.read',
      { worktree: remote.worktree, relativePath: readPath },
      {
        timeoutMs: 15_000,
        expectedEnvironmentPairingRevision: remote.expectedEnvironmentPairingRevision
      }
    )
  } catch (err) {
    // Why: files.read rejects binary paths with the typed 'binary_file' error; fall
    // back to the base64 preview RPC so PDFs/images render like local/SSH paths.
    // Match the exact typed error so an unrelated failure can't spoof the fallback.
    if (err instanceof RuntimeRpcCallError && err.message === 'binary_file') {
      // Why: baseline checks call this too and discard binary content, so paging is opt-in.
      return readRemoteFilePreview(remote, { pageOversized: pageOversizedBinary === true })
    }
    throw err
  }
  if (result.truncated) {
    // Why here: a file under 512 KiB needs no extra call; a bigger one is sized before it is paged in.
    const held = largeFileGate
      ? largeFileInfo((await statRemoteRuntimeFile(remote)).size, largeFileGate === 'allowed')
      : null
    if (held && held.state !== 'allowed') {
      return { content: '', isBinary: false, largeFile: held }
    }
    // Why: files.read stops at 512 KiB to fit one reply; a truncated payload saved as
    // editable content would drop the rest of the file, so read the whole file in chunks.
    const paged = await readRemoteFileInChunks(remote)
    if (paged.kind === 'ok') {
      return held
        ? { ...pagedTextFileResult(paged.bytes), largeFile: held }
        : pagedTextFileResult(paged.bytes)
    }
    throw new Error(
      paged.kind === 'unsupported'
        ? `Remote file is larger than the 512 KB this ${PRODUCT_NAME} server can send. Update the server to open it.`
        : `Remote file is too large to open in the editor (${paged.size} bytes)`
    )
  }
  return { content: result.content, isBinary: false }
}

export async function readRuntimeFilePreview(
  context: RuntimeFileOperationArgs,
  filePath: string,
  access?: LocalFileAccess
): Promise<RuntimeFilePreviewResult> {
  assertExternalSshReadOwnership(
    context.target,
    context.connectionId,
    context.expectedExternalSshTargetId
  )
  const remoteArgs = getRemoteFileArgs(context, filePath)
  const runtimeTarget = context.target
  // A chat attachment lives in the paired server's store, outside every worktree; that server
  // reads it back itself (an older one answers method_not_found, and the preview falls back).
  if (
    !remoteArgs &&
    runtimeTarget.kind === 'environment' &&
    isAgentSessionAttachmentStorePath(filePath)
  ) {
    return callRuntimeRpc<RuntimeFilePreviewResult>(
      runtimeTarget,
      'agentSessionAttachment.read',
      { path: filePath },
      { timeoutMs: 15_000 }
    )
  }
  if (!remoteArgs) {
    if (hasRemoteRuntimeOwner(context)) {
      throw new Error('Remote file is outside the owning runtime worktree')
    }
    return window.api.fs.readFile({
      filePath,
      connectionId: context.connectionId,
      ...localAccess(context.connectionId, access)
    })
  }
  return readRemoteFilePreview(
    {
      target: remoteArgs.target,
      worktree: remoteArgs.worktreeSelector,
      relativePath: remoteArgs.relativePath
    },
    { pageOversized: true }
  )
}

export { downloadRuntimeFile } from './runtime-file-download-client'
