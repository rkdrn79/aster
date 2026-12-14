import type { ResearchComputeSample } from './research-compute-probe'
import { placementServerLine, type ResearchPlacementServer } from './research-remote-run'

/** A GPU with this much memory in use, or this busy, is not free for a new Run. */
const BUSY_MEMORY_MIB = 1024
const BUSY_UTILIZATION_PERCENT = 10
/** Node states SLURM can place work on; `down`, `drain`, `fail`, `maint` and `*` (silent) are not. */
const USABLE_NODE_STATE = /^(idle|mix|alloc|comp|resv|plan)/i

export type ResearchServerCapacity = {
  slurm: boolean
  gpusTotal: number | null
  gpusFree: number | null
  pendingJobs: number | null
  pendingGpus: number | null
  /** The earliest start SLURM estimates for one of the user's own pending jobs. */
  myNextStart: string | null
}

function slurmCapacity(
  sample: ResearchComputeSample
): Pick<ResearchServerCapacity, 'gpusTotal' | 'gpusFree'> | null {
  // Why by node name: a node in several partitions is listed once per partition.
  const nodes = new Map<string, { total: number; used: number; usable: boolean }>()
  for (const node of sample.slurm.nodes) {
    if (node.gpuTotal <= 0 || nodes.has(node.name)) {
      continue
    }
    nodes.set(node.name, {
      total: node.gpuTotal,
      used: node.gpuUsed,
      usable: USABLE_NODE_STATE.test(node.state) && !node.state.endsWith('*')
    })
  }
  if (nodes.size === 0) {
    return null
  }
  let total = 0
  let free = 0
  for (const node of nodes.values()) {
    total += node.total
    if (node.usable) {
      free += Math.max(0, node.total - node.used)
    }
  }
  return { gpusTotal: total, gpusFree: free }
}

function deviceCapacity(
  sample: ResearchComputeSample
): Pick<ResearchServerCapacity, 'gpusTotal' | 'gpusFree'> | null {
  if (sample.gpu.status !== 'ok' || sample.gpu.devices.length === 0) {
    return null
  }
  const withProcess = new Set(sample.gpu.processes.map((process) => process.gpuUuid))
  const free = sample.gpu.devices.filter(
    (device) =>
      !withProcess.has(device.uuid) &&
      (device.memoryUsedMiB ?? 0) < BUSY_MEMORY_MIB &&
      (device.utilizationPercent ?? 0) < BUSY_UTILIZATION_PERCENT
  )
  return { gpusTotal: sample.gpu.devices.length, gpusFree: free.length }
}

/** Free GPUs and the SLURM queue as one read of a server sees them. */
export function summarizeResearchServerCapacity(
  sample: ResearchComputeSample
): ResearchServerCapacity {
  const slurm = sample.slurm.status === 'ok'
  // Why SLURM's nodes first: a login node has no GPU of its own, and its nodes are the real count.
  const gpus = (slurm ? slurmCapacity(sample) : null) ?? deviceCapacity(sample)
  const pending = slurm ? sample.slurm.queue.filter((entry) => entry.state === 'PD') : []
  const starts = slurm
    ? sample.slurm.jobs
        .filter((job) => job.state === 'PD' && job.startTime)
        .map((job) => Date.parse(job.startTime ?? ''))
        .filter((time) => Number.isFinite(time))
    : []
  return {
    slurm,
    gpusTotal: gpus?.gpusTotal ?? null,
    gpusFree: gpus?.gpusFree ?? null,
    pendingJobs: slurm ? pending.length : null,
    pendingGpus: slurm ? pending.reduce((sum, entry) => sum + entry.gpuCount, 0) : null,
    myNextStart: starts.length ? new Date(Math.min(...starts)).toISOString() : null
  }
}

/** One row of the comparison. `waitSeconds` is for the request being placed, when there is one. */
export function placementServerFromSample(input: {
  name: string
  targetId: string | null
  home: boolean
  chosen: boolean
  sample: ResearchComputeSample | null
  /** Why the server could not be read, when `sample` is null or not ok. */
  message?: string | null
  waitSeconds: number | null
  budget: ResearchPlacementServer['budget']
}): ResearchPlacementServer {
  const { sample } = input
  const readable = sample !== null && sample.status === 'ok'
  const capacity = readable ? summarizeResearchServerCapacity(sample) : null
  const state: ResearchPlacementServer['state'] = readable
    ? 'ok'
    : sample?.status === 'unsupported-host'
      ? 'unsupported'
      : 'unreachable'
  const base = {
    name: input.name,
    targetId: input.targetId,
    home: input.home,
    chosen: input.chosen,
    state,
    message: readable ? null : (input.message ?? sample?.message ?? null),
    slurm: capacity?.slurm ?? false,
    gpusTotal: capacity?.gpusTotal ?? null,
    gpusFree: capacity?.gpusFree ?? null,
    pendingJobs: capacity?.pendingJobs ?? null,
    pendingGpus: capacity?.pendingGpus ?? null,
    myNextStart: capacity?.myNextStart ?? null,
    waitSeconds: readable ? input.waitSeconds : null,
    budget: input.budget
  }
  return { ...base, line: placementServerLine(base) }
}
