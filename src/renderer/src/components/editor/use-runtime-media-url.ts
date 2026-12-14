import { useEffect, useState } from 'react'
import type { LocalFileAccess } from '../../../../shared/local-file-access'
import type { RuntimeFileOperationArgs } from '@/runtime/runtime-file-client-types'
import { getRemoteFileArgs, hasRemoteRuntimeOwner } from '@/runtime/runtime-file-routing'
import { requestRemoteMediaUrl } from '@/runtime/runtime-media-url'
import { pinRemoteFileAddress } from '@/runtime/runtime-paged-file-read'
import { runtimeTargetEnvironmentId } from '@/runtime/runtime-client-target'

export type RuntimeMediaUrlState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; url: string }
  | { status: 'failed' }

type MediaOwner = Omit<RuntimeFileOperationArgs, 'connectionId'> & {
  connectionId?: string | null
}

/** The playable URL of a local or remote video file, or null when this window cannot serve it. */
export async function loadRuntimeMediaUrl(
  absolutePath: string,
  owner: MediaOwner,
  access?: LocalFileAccess
): Promise<string | null> {
  const context = { ...owner, connectionId: owner.connectionId ?? undefined }
  const remote = getRemoteFileArgs(context, absolutePath)
  if (remote) {
    const granted = await requestRemoteMediaUrl(
      pinRemoteFileAddress({
        target: remote.target,
        worktree: remote.worktreeSelector,
        relativePath: remote.relativePath
      })
    )
    return granted?.url ?? null
  }
  // Why: a paired workspace never falls back to this machine's copy of the path.
  if (hasRemoteRuntimeOwner(context) || context.connectionId) {
    return null
  }
  const local = await window.api.fs.readFile({
    filePath: absolutePath,
    ...(access ? { access } : {})
  })
  return local.mediaUrl ?? null
}

/** Resolves `absolutePath` to a streaming URL once `enabled`; the owner decides local or remote. */
export function useRuntimeMediaUrl(
  absolutePath: string | null,
  owner: MediaOwner | null,
  access: LocalFileAccess | undefined,
  enabled: boolean
): RuntimeMediaUrlState {
  const [state, setState] = useState<{ key: string; value: RuntimeMediaUrlState }>()
  const key =
    absolutePath && owner
      ? JSON.stringify([
          absolutePath,
          owner.worktreeId,
          owner.worktreePath,
          owner.connectionId ?? null,
          runtimeTargetEnvironmentId(owner.target)
        ])
      : ''
  useEffect(() => {
    if (!enabled || !absolutePath || !owner) {
      return
    }
    let active = true
    setState({ key, value: { status: 'loading' } })
    loadRuntimeMediaUrl(absolutePath, owner, access).then(
      (url) => {
        if (active) {
          setState({ key, value: url ? { status: 'ready', url } : { status: 'failed' } })
        }
      },
      () => {
        if (active) {
          setState({ key, value: { status: 'failed' } })
        }
      }
    )
    return () => {
      active = false
    }
    // Why the key: callers rebuild equal owner objects on unrelated store updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, access?.kind])
  if (!enabled) {
    return { status: 'idle' }
  }
  if (!absolutePath || !owner) {
    return { status: 'failed' }
  }
  return state?.key === key ? state.value : { status: 'idle' }
}
