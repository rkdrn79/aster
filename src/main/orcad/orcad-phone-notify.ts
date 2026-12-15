import { getRepoMainWorktreeId } from '../../shared/worktree/id'
import { installAgentHookNoticeDelivery } from '../agent-hooks/agent-hook-notice-delivery'
import {
  startPausedRemoteRunNotes,
  startResearchAttention,
  startResearchAttentionPushes
} from '../research/attention/research-attention'
import { notePausedRemoteRun } from '../research/attention/research-remote-run-paused-note'
import { readResearchRunWatches } from '../research/research-run-watch-store'
import { resolveResearchProjectRoot } from '../research/research-project-files'
import { readResearchProject } from '../research/research-project-overview'
import { onResearchRunEnd } from '../research/workers/research-run-end-events'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { setPhoneNotifyControl } from '../runtime/phone-notify/phone-notify-control'
import { loadOrCreateVapidKeys } from '../runtime/phone-notify/phone-notify-files'
import {
  PhoneNotifyRunWatch,
  type PhoneNotifyWatchedRun
} from '../runtime/phone-notify/phone-notify-run-watch'
import { startPhoneNotifyResearch } from '../runtime/phone-notify/phone-notify-research-wiring'
import { PhoneNotifyService } from '../runtime/phone-notify/phone-notify-service'
import { PhoneNotifySubscriptionStore } from '../runtime/phone-notify/phone-notify-subscription-store'
import type { OrcaRuntimeRpcServer } from '../runtime/runtime-rpc'
import type { OrcadRuntimeCleanup } from './orcad-runtime-lifetime'

async function readWatchedRuns(
  runtime: OrcaRuntimeService,
  worktreeId: string
): Promise<PhoneNotifyWatchedRun[]> {
  const overview = await readResearchProject(
    await resolveResearchProjectRoot(runtime, `id:${worktreeId}`)
  )
  return overview.experiments.flatMap((experiment) =>
    experiment.runs.map((run) => ({
      experiment: experiment.slug,
      experimentName: experiment.name || experiment.slug,
      run: run.id,
      runName: run.name || run.id,
      state: run.state
    }))
  )
}

/**
 * Web Push from this host to subscribed phones: agents that need the user, and Runs that end.
 * A failure here leaves phone access and everything else running, just without background alerts.
 */
export function startOrcadPhoneNotify(input: {
  runtime: OrcaRuntimeService
  rpc: OrcaRuntimeRpcServer
  userDataPath: string
  registerCleanup: (cleanup: OrcadRuntimeCleanup) => void
}): void {
  // Why here, push or not: this server's agents post loop-guard and escalation notices to its own
  // hook server, and with no listener they were dropped on every server, Mac on or off. They go
  // out through the runtime's notification lane; `agentHookServer.stop()` unsets it at shutdown.
  installAgentHookNoticeDelivery(() => input.runtime)
  // The inbox and its signals, and the D6 note to chats, work with or without phone push.
  const attention = startResearchAttention(input.runtime)
  input.registerCleanup(
    startPausedRemoteRunNotes({
      service: attention,
      runtime: input.runtime,
      note: async (item) =>
        notePausedRemoteRun(input.runtime, item, (await readResearchRunWatches()).watches)
    })
  )
  try {
    const stop = startPhoneNotify(input)
    if (stop) {
      input.registerCleanup(stop)
    }
  } catch (error) {
    console.warn(
      '[phone-notify] Phone notifications unavailable:',
      error instanceof Error ? error.message : String(error)
    )
  }
}

function startPhoneNotify(input: {
  runtime: OrcaRuntimeService
  rpc: OrcaRuntimeRpcServer
  userDataPath: string
}): (() => void) | null {
  const registry = input.rpc.getDeviceRegistry()
  if (!registry) {
    return null
  }
  const service = new PhoneNotifyService({
    store: new PhoneNotifySubscriptionStore(input.userDataPath),
    vapid: loadOrCreateVapidKeys(input.userDataPath),
    isPairedDevice: (deviceId) => registry.getDevice(deviceId) !== null
  })
  const wanted = (): boolean => service.activeSubscriptions().length > 0
  const research = startPhoneNotifyResearch({
    send: (message) => service.notifyMessage(message),
    repos: () => input.runtime.listVisibleRepos(),
    startInboxPushes: (onNew) =>
      startResearchAttentionPushes({
        service: startResearchAttention(input.runtime),
        runtime: input.runtime,
        isWanted: wanted,
        onNew
      }),
    // Why both this and the overview poll below: the lane also sees ends the poll never does (a
    // SLURM job that timed out, results returned from another server). Both make the same push
    // key, so one end is one push whichever sees it first.
    onRunEnd: onResearchRunEnd
  })
  const stopListening = input.runtime.onNotificationDispatched((event) => {
    void service.notifyDispatched(event)
    research.onNotification(event)
  })
  const runWatch = new PhoneNotifyRunWatch({
    listWorktreeIds: () => input.runtime.listVisibleRepos().map(getRepoMainWorktreeId),
    readRuns: (worktreeId) => readWatchedRuns(input.runtime, worktreeId),
    isWanted: wanted,
    onRunEnded: (run) => research.onRunEnded(run)
  })
  runWatch.start()
  setPhoneNotifyControl(service)
  return () => {
    setPhoneNotifyControl(null)
    stopListening()
    runWatch.stop()
    research.stop()
    service.stop()
  }
}
