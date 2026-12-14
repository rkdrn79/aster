import type { ResearchComputeSample } from '../../../../shared/research/research-compute-probe'
import { summarizeSlurmHost } from './research-slurm-summary'

/** How far Aster got in reaching a registered server, from the one `researchCompute:sample` read. */
export type ResearchComputeServerState =
  | 'not-read'
  | 'waiting'
  | 'reading'
  | 'reachable'
  | 'not-connected'
  | 'unreachable'
  | 'unsupported'

export type ResearchComputeServerGpus = {
  free: number
  total: number
  /** Jobs waiting in the scheduler's queue, anyone's; null without SLURM. */
  pendingJobs: number | null
  slurm: boolean
}

export type ResearchComputeServerRow = {
  targetId: string
  label: string
  /** This page reads the server; the others are listed, and read once the person asks. */
  read: boolean
  connected: boolean
  state: ResearchComputeServerState
  /** The probe's own words when it could not reach the server. */
  message: string | null
  /** Null when the server is not read, or has no GPU to count. */
  gpus: ResearchComputeServerGpus | null
  /** Runs of the person's projects that were sent to this server and have not ended there. */
  remoteRuns: number
}

/** `Beta` and ` beta ` are one server: a Run records the name as the person saw it. */
export function remoteRunServerKey(name: string): string {
  return name.trim().toLowerCase()
}

/**
 * Free GPUs of one server: what the scheduler has not allocated on nodes that take jobs, else the
 * devices with no compute process. Null when the sample has no GPU to count.
 */
export function researchComputeServerGpus(
  sample: ResearchComputeSample
): ResearchComputeServerGpus | null {
  if (sample.status !== 'ok') {
    return null
  }
  if (sample.slurm.status !== 'missing' && sample.slurm.nodes.length) {
    const summary = summarizeSlurmHost(sample)
    if (summary.gpuTotal > 0) {
      return {
        free: summary.gpuUnallocated,
        total: summary.gpuTotal,
        pendingJobs: summary.pendingJobs,
        slurm: true
      }
    }
  }
  if (sample.gpu.status === 'ok' && sample.gpu.devices.length) {
    // Why processes: nvidia-smi knows usage, not scheduler allocation.
    const busy = new Set(sample.gpu.processes.map((process) => process.gpuUuid)).size
    return {
      free: Math.max(0, sample.gpu.devices.length - busy),
      total: sample.gpu.devices.length,
      pendingJobs: null,
      slurm: false
    }
  }
  return null
}

function serverState(
  host: { read: boolean },
  sample: ResearchComputeSample | undefined,
  pending: boolean
): ResearchComputeServerState {
  if (!host.read) {
    return 'not-read'
  }
  if (!sample) {
    return pending ? 'reading' : 'waiting'
  }
  switch (sample.status) {
    case 'ok':
      return 'reachable'
    case 'not-connected':
      return 'not-connected'
    case 'unsupported-host':
      return 'unsupported'
    case 'error':
      return 'unreachable'
  }
}

/** One row for every SSH server registered in Aster, read or not, in the order given. */
export function researchComputeServerRows(input: {
  hosts: readonly { targetId: string; label: string; connected: boolean; selected: boolean }[]
  samples: Readonly<Record<string, ResearchComputeSample>>
  pending: ReadonlySet<string>
  /** Runs sent to each server that have not ended there, by `remoteRunServerKey`. */
  remoteRuns: ReadonlyMap<string, number>
}): ResearchComputeServerRow[] {
  return input.hosts.map((host) => {
    const sample = host.selected ? input.samples[host.targetId] : undefined
    return {
      targetId: host.targetId,
      label: host.label,
      read: host.selected,
      connected: host.connected,
      state: serverState({ read: host.selected }, sample, input.pending.has(host.targetId)),
      message: sample && sample.status !== 'ok' ? sample.message : null,
      gpus: sample ? researchComputeServerGpus(sample) : null,
      remoteRuns: input.remoteRuns.get(remoteRunServerKey(host.label)) ?? 0
    }
  })
}
