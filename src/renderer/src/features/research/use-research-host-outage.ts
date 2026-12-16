import { useNativeChatHostOutage } from '@/components/native-chat/use-native-chat-host-outage'
import { useAppStore } from '@/store'
import { selectRuntimeAwareSshStatus } from '@/store/slices/runtime-environment-ssh-selectors'
import { parseExecutionHostId } from '../../../../shared/execution-host'
import { useRemoteHostLabel } from './research-host-label'

export type ResearchHostOutage = { kind: 'offline' | 'reconnecting'; label: string }

/**
 * Whether the server a project lives on is out of reach now: a paired server's runtime, or an SSH
 * host. Null for this computer and for a host that answers. Pages say it once, quietly, instead of
 * showing an empty list or a raw error.
 */
export function useResearchHostOutage(
  hostId: string | null | undefined
): ResearchHostOutage | null {
  const host = parseExecutionHostId(hostId)
  const runtime = useNativeChatHostOutage(
    host?.kind === 'runtime'
      ? { kind: 'environment', environmentId: host.environmentId }
      : { kind: 'local' }
  )
  const sshStatus = useAppStore((state) =>
    host?.kind === 'ssh' ? selectRuntimeAwareSshStatus(state, null, host.targetId) : 'connected'
  )
  const label = useRemoteHostLabel(hostId)
  if (host?.kind === 'runtime') {
    return runtime ? { kind: runtime.kind, label: runtime.hostLabel } : null
  }
  if (host?.kind === 'ssh' && sshStatus !== 'connected' && sshStatus !== null) {
    const retrying =
      sshStatus === 'connecting' || sshStatus === 'reconnecting' || sshStatus === 'deploying-relay'
    return { kind: retrying ? 'reconnecting' : 'offline', label: label ?? host.targetId }
  }
  return null
}
