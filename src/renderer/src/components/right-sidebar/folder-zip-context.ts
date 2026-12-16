import { isWebClientLocation } from '@/lib/web-client-location'
import { runtimeTargetForOwnerEnvironment } from '@/runtime/runtime-client-target'
import type { RuntimeFileOperationArgs } from '@/runtime/runtime-file-client-types'

/**
 * Where "Download as zip" reads the active project: this computer or its paired server. Null for
 * the web client (no save dialog) and for a direct SSH project, whose hosts keep their own download.
 */
export function buildFolderZipContext(args: {
  worktreeId: string | null
  worktreePath: string | null
  ownerRuntimeEnvironmentId: string | null
  sshConnectionId: string | null | undefined
}): RuntimeFileOperationArgs | null {
  if (!args.worktreeId || !args.worktreePath || args.sshConnectionId || isWebClientLocation()) {
    return null
  }
  return {
    target: runtimeTargetForOwnerEnvironment(args.ownerRuntimeEnvironmentId),
    worktreeId: args.worktreeId,
    worktreePath: args.worktreePath
  }
}
