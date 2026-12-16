import { useAppStore } from '@/store'
import { useNativeChatHostOutage } from '@/components/native-chat/use-native-chat-host-outage'
import { selectRuntimeAwareSshStatus } from '@/store/slices/runtime-environment-ssh-selectors'
import { parseExecutionHostId } from '../../../../shared/execution-host'

/**
 * Whether the server that holds this project is not reachable now: a paired server that is down or
 * reconnecting, or an SSH host that is not connected. A project on this Mac is never offline.
 */
export function useFiguresHostOffline(hostId: string): boolean {
  const host = parseExecutionHostId(hostId)
  const outage = useNativeChatHostOutage(
    host?.kind === 'runtime'
      ? { kind: 'environment', environmentId: host.environmentId }
      : { kind: 'local' }
  )
  const sshTarget = host?.kind === 'ssh' ? host.targetId : null
  const sshStatus = useAppStore((state) =>
    sshTarget === null ? null : selectRuntimeAwareSshStatus(state, null, sshTarget)
  )
  return outage !== null || (sshTarget !== null && sshStatus !== 'connected')
}
