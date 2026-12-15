import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { getAppEnvironment } from '../../shared/app-environment'
import { requirePhoneRelayControl } from '../runtime/phone-relay-control'
import { readPhoneNotifySubscriptions } from '../runtime/phone-notify/phone-notify-files'
import { RESEARCH_MIRROR_RUNS_FILE } from '../research/mirror/research-mirror-supervisor'
import type { OrcadKeepAliveReason } from './orcad-keep-alive'

// What a managed orcad is kept up for with no client (orcad-keep-alive.ts), read from the files
// and services that already hold the facts. Each answers "is the host needed for this now"; the
// governor puts the cap on it. Heavy modules load on first read, so idle-exit setup stays light.

/** The relay is on and at least one phone is paired through it: its requests need this host. */
async function phoneAccessBusy(): Promise<boolean> {
  let control: ReturnType<typeof requirePhoneRelayControl>
  try {
    control = requirePhoneRelayControl()
  } catch {
    return false
  }
  return control.status().relayHost !== null && control.devices(undefined).devices.length > 0
}

/** A phone is subscribed to alerts from this host ("needs you", "Run ended"). */
function phoneAlertsBusy(userDataPath: string): boolean {
  const subscriptions = readPhoneNotifySubscriptions(userDataPath)
  if (subscriptions === null) {
    throw new Error('the phone notification subscriptions cannot be read')
  }
  return subscriptions.length > 0
}

const targetRunsSchema = z.object({
  runs: z.array(z.object({ endedAt: z.string().nullable() }).passthrough())
})

/**
 * A Run this server carries home through a mirror (home end), or one it runs for a mirror whose
 * home reads its results through this server (target end), has not ended.
 */
async function mirrorRunsBusy(): Promise<boolean> {
  const { readResearchRemoteActiveRuns } =
    await import('../research/remote-run/research-remote-run-store')
  if ((await readResearchRemoteActiveRuns()).some((run) => typeof run.mirrorId === 'string')) {
    return true
  }
  let text: string
  try {
    text = await readFile(
      join(getAppEnvironment().getPath('userData'), RESEARCH_MIRROR_RUNS_FILE),
      'utf8'
    )
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return false
    }
    throw error
  }
  return targetRunsSchema.parse(JSON.parse(text)).runs.some((run) => run.endedAt === null)
}

/** A SLURM job linked to a Run has not been seen to end yet. */
async function slurmLinksBusy(): Promise<boolean> {
  const { readResearchSlurmRunLinks } = await import('../research/research-slurm-run-links')
  return (await readResearchSlurmRunLinks()).links.some((link) => !link.closedAt)
}

/** A job this host is to release when GPUs free up is held. */
async function heldJobsBusy(): Promise<boolean> {
  const { researchGpuHeldJobsKeepHostBusy } = await import('../research/research-gpu-held-signals')
  return researchGpuHeldJobsKeepHostBusy()
}

/** The reasons that need no service's cooperation; graphs and workers register themselves. */
export function orcadFileBackedKeepAliveReasons(input: {
  userDataPath: string
}): OrcadKeepAliveReason[] {
  return [
    { name: 'phone-access', busy: phoneAccessBusy },
    { name: 'phone-alerts', busy: () => phoneAlertsBusy(input.userDataPath) },
    { name: 'mirror-runs', busy: mirrorRunsBusy },
    { name: 'slurm-links', busy: slurmLinksBusy },
    { name: 'held-jobs', busy: heldJobsBusy }
  ]
}
