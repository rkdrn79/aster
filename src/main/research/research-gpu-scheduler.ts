import {
  buildResearchSlurmMyJobsCommand,
  type ResearchSlurmJob
} from '../../shared/research/research-compute-probe'
import { parseResearchSlurmJobLines } from '../../shared/research/research-compute-probe-output'
import {
  computeResearchGpuBudget,
  decideGpuSubmission,
  isAsterHeldJob,
  planGpuReleases,
  projectKeyForSlurmJob,
  type ResearchGpuHostBudget,
  type ResearchGpuProjectFolder
} from '../../shared/research/research-gpu-budget'
import { asterSlurmJobComment } from '../../shared/research/research-gpu-policy'
import {
  buildSlurmReleaseCommand,
  buildSlurmSubmitCommand,
  parseSlurmSubmitOutput,
  type ResearchSlurmActionResult,
  type ResearchSlurmSubmitParams
} from '../../shared/research/research-slurm-actions'
import { knownSshHostPlatform } from '../ssh/ssh-host-platform-memo'
import { readResearchComputeLinks } from './research-compute-links-repository'
import { researchComputeRunsHere, runResearchComputeCommand } from './research-compute-transport'
import {
  noteHeldJobsGone,
  noteHeldResearchGpuJobs,
  resetHeldJobSignalsForTests
} from './research-gpu-held-signals'
import { readResearchGpuPolicy } from './research-gpu-policy-repository'
import { trackLinkedResearchSlurmJobs } from './research-slurm-run-links'

export const SCHEDULER_TIMEOUT_MS = 30_000
const DISPATCH_INTERVAL_MS = 60_000

type HostFolders = { folders: ResearchGpuProjectFolder[]; resolvedPaths: Record<string, string> }

const foldersByHost = new Map<string, HostFolders>()

/** The Compute page's project folders for a host, from its latest read of that host. */
export function rememberResearchGpuProjectFolders(targetId: string, folders: HostFolders): void {
  foldersByHost.set(targetId, folders)
}

async function hostFolders(targetId: string): Promise<HostFolders> {
  const remembered = foldersByHost.get(targetId)
  if (remembered) {
    return remembered
  }
  // Before the page has read this host, linked folders still say which project a job is in.
  const links = await readResearchComputeLinks().catch(() => null)
  return {
    folders: (links?.links ?? []).flatMap((link) =>
      link.targetId === targetId && link.projectId
        ? [{ path: link.remotePath, projectKey: `project:${link.projectId}` }]
        : []
    ),
    resolvedPaths: {}
  }
}

// Why per host: a submit and a release must not both read the same free room and both take it.
const hostLocks = new Map<string, Promise<unknown>>()

export function withHostLock<T>(targetId: string, work: () => Promise<T>): Promise<T> {
  const next = (hostLocks.get(targetId) ?? Promise.resolve()).then(work, work)
  hostLocks.set(
    targetId,
    next.catch(() => undefined)
  )
  return next
}

type BudgetRead =
  | { status: 'ok'; budget: ResearchGpuHostBudget | null; jobs: ResearchSlurmJob[] }
  | { status: 'error'; message: string }

/** Null budget when the user set no GPU limit for the host; then nothing is read. */
export async function readResearchGpuHostBudget(
  targetId: string,
  dial: boolean
): Promise<BudgetRead> {
  const policy = await readResearchGpuPolicy()
  if (!policy.hosts.some((host) => host.targetId === targetId)) {
    return { status: 'ok', budget: null, jobs: [] }
  }
  if (knownSshHostPlatform(targetId)?.os === 'win32') {
    return { status: 'error', message: 'GPU budgets need a Linux SLURM host.' }
  }
  const result = await runResearchComputeCommand(
    targetId,
    dial,
    buildResearchSlurmMyJobsCommand(),
    SCHEDULER_TIMEOUT_MS
  )
  if (result.status !== 'ok') {
    return {
      status: 'error',
      message: result.status === 'error' ? result.message : 'This host is not connected.'
    }
  }
  const jobs = parseResearchSlurmJobLines(result.stdout)
  const { folders, resolvedPaths } = await hostFolders(targetId)
  return {
    status: 'ok',
    budget: computeResearchGpuBudget(policy, targetId, jobs, (job) =>
      projectKeyForSlurmJob(job, folders, resolvedPaths)
    ),
    jobs
  }
}

export { heldJobsAsListed } from '../../shared/research/research-gpu-budget'

function failed(message: string): ResearchSlurmActionResult {
  return { ok: false, jobId: null, estimate: null, held: false, message }
}

/** A Run the job writes into: its train.log takes the job's output; its name tags the job. */
export type ResearchSlurmRunOutput = { outputPath: string; runName: string }

/** sbatch within the user's GPU limits: a job that would exceed them is queued held instead. */
export function submitResearchSlurmJobWithBudget(
  { targetId, request, testOnly, projectKey, dial = false }: ResearchSlurmSubmitParams,
  runOutput?: ResearchSlurmRunOutput
): Promise<ResearchSlurmActionResult> {
  return withHostLock(targetId, async () => {
    const read = await readResearchGpuHostBudget(targetId, dial)
    if (read.status === 'error') {
      return failed(`The GPU budget could not be checked: ${read.message}`)
    }
    if (read.budget && request.gpus === undefined) {
      return failed('Set the GPU count: this host has GPU limits, and #SBATCH lines are not read.')
    }
    const decision = decideGpuSubmission(read.budget, projectKey ?? null, request.gpus ?? 0)
    const command = buildSlurmSubmitCommand(request, testOnly, {
      comment: projectKey ? asterSlurmJobComment(projectKey, runOutput?.runName) : undefined,
      hold: decision.hold && !testOnly,
      outputPath: runOutput?.outputPath
    })
    const result = await runResearchComputeCommand(targetId, dial, command, SCHEDULER_TIMEOUT_MS)
    if (result.status !== 'ok') {
      return failed(result.status === 'error' ? result.message : 'This host is not connected.')
    }
    const parsed = parseSlurmSubmitOutput(result.stdout, testOnly)
    if (!decision.hold || !parsed.ok) {
      return parsed
    }
    return testOnly
      ? {
          ...parsed,
          message: `${parsed.message} Under your GPU limits it would wait held: ${decision.reason}`
        }
      : {
          ...parsed,
          held: true,
          message: `Job ${parsed.jobId} is held: ${decision.reason} Aster releases it when GPUs free up.`
        }
  })
}

export type ResearchGpuDispatch = { at: string; released: string[]; message: string | null }

const lastDispatchByHost = new Map<string, ResearchGpuDispatch>()

export function lastResearchGpuDispatch(targetId: string): ResearchGpuDispatch | null {
  return lastDispatchByHost.get(targetId) ?? null
}

// ---------------------------------------------------------------------------------------------
// Who releases held jobs (docs/ASTER-MAC-OFF.md D3).

/**
 * Inside orcad the host releases its own held jobs, with the Mac off too, and says so
 * (`releaseOwner: 'host'` in `researchGpu.status`), so a desktop that reaches this server skips
 * it and the two never both read the same free room.
 */
export function researchGpuReleaseOwnerHere(targetId: string): 'host' | null {
  return researchComputeRunsHere(targetId) ? 'host' : null
}

type ReleaseOwnerCheck = (targetId: string) => Promise<boolean>
let hostReleases: ReleaseOwnerCheck = async () => false

/** The desktop asks each server's orcad whether it releases for itself; see `dispatchAll...`. */
export function setResearchGpuHostReleaseCheck(check: ReleaseOwnerCheck): void {
  hostReleases = check
}

/** Releases the held jobs that now fit, highest priority and oldest first. */
export function dispatchHeldResearchGpuJobs(targetId: string): Promise<string[]> {
  return withHostLock(targetId, async () => {
    const at = new Date().toISOString()
    // Why dial: setting a GPU limit for a host is the user's consent to read it for the budget.
    const read = await readResearchGpuHostBudget(targetId, true)
    if (read.status === 'error') {
      lastDispatchByHost.set(targetId, { at, released: [], message: read.message })
      return []
    }
    noteHeldResearchGpuJobs(targetId, read)
    const released = read.budget?.autoRelease ? planGpuReleases(read.budget) : []
    if (!released.length) {
      return []
    }
    const result = await runResearchComputeCommand(
      targetId,
      true,
      buildSlurmReleaseCommand(released),
      SCHEDULER_TIMEOUT_MS
    )
    const ok = result.status === 'ok' && !/error/i.test(result.stdout)
    lastDispatchByHost.set(targetId, {
      at,
      released: ok ? released : [],
      message: ok ? null : result.status === 'ok' ? result.stdout.trim() : 'Release failed.'
    })
    if (ok) {
      noteHeldJobsGone(targetId, released)
    }
    return ok ? released : []
  })
}

/** With a host's limits removed nothing would release its held jobs, so release them all now. */
export function releaseAllHeldResearchGpuJobs(targetId: string): Promise<string[]> {
  return withHostLock(targetId, async () => {
    const result = await runResearchComputeCommand(
      targetId,
      true,
      buildResearchSlurmMyJobsCommand(),
      SCHEDULER_TIMEOUT_MS
    )
    if (result.status !== 'ok') {
      return []
    }
    const held = parseResearchSlurmJobLines(result.stdout)
      .filter(isAsterHeldJob)
      .map((job) => job.jobId)
    if (held.length) {
      await runResearchComputeCommand(
        targetId,
        true,
        buildSlurmReleaseCommand(held),
        SCHEDULER_TIMEOUT_MS
      )
    }
    return held
  })
}

let dispatching = false

export async function dispatchAllHeldResearchGpuJobs(): Promise<void> {
  if (dispatching) {
    return
  }
  dispatching = true
  try {
    const policy = await readResearchGpuPolicy()
    for (const host of policy.hosts) {
      try {
        if (host.autoRelease) {
          // Why skip: that host's own server releases for it, with this computer closed too.
          if (await hostReleases(host.targetId).catch(() => false)) {
            continue
          }
          await dispatchHeldResearchGpuJobs(host.targetId)
        } else if (researchComputeRunsHere(host.targetId)) {
          // Not released automatically, but the person is told when a job waits for them.
          await withHostLock(host.targetId, async () => {
            const read = await readResearchGpuHostBudget(host.targetId, true)
            if (read.status === 'ok') {
              noteHeldResearchGpuJobs(host.targetId, read)
            }
          })
        }
      } catch (error) {
        console.warn('[research-gpu] release pass failed', host.targetId, error)
      }
    }
  } catch (error) {
    console.warn('[research-gpu] GPU limits could not be read', error)
  } finally {
    dispatching = false
  }
}

const dispatchTimers: ReturnType<typeof setInterval>[] = []

export type ResearchGpuDispatcherOptions = {
  /** How often held jobs are looked at. */
  releaseEveryMs?: number
  /** How often linked SLURM jobs are read for how they ended. */
  trackEveryMs?: number
}

/**
 * Runs while this host does. Held jobs wait in the SLURM queue while it is closed, so inside
 * orcad this is what releases them overnight: every minute, with the person's policy, and reads
 * linked jobs' states every two minutes.
 */
export function startResearchGpuDispatcher(options: ResearchGpuDispatcherOptions = {}): void {
  if (dispatchTimers.length) {
    return
  }
  const releaseEvery = options.releaseEveryMs ?? DISPATCH_INTERVAL_MS
  const trackEvery = options.trackEveryMs ?? DISPATCH_INTERVAL_MS
  const release = setInterval(() => void dispatchAllHeldResearchGpuJobs(), releaseEvery)
  const track = setInterval(() => void trackLinkedResearchSlurmJobs(), trackEvery)
  release.unref?.()
  track.unref?.()
  dispatchTimers.push(release, track)
  // Held jobs and jobs linked before a restart changed while this host was away; read them once now.
  void dispatchAllHeldResearchGpuJobs()
  void trackLinkedResearchSlurmJobs()
}

/** Test seam: stops the timers and forgets what was seen. */
export function stopResearchGpuDispatcherForTests(): void {
  for (const timer of dispatchTimers.splice(0)) {
    clearInterval(timer)
  }
  resetHeldJobSignalsForTests()
  hostReleases = async () => false
}
