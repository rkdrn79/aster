import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host'
import {
  buildSlurmCancelCommand,
  buildSlurmReleaseCommand
} from '../../shared/research/research-slurm-actions'
import {
  ResearchRecordChangedError,
  requireUnchangedRecord
} from './attention/research-decision-binding'
import { ResearchRemoteRefusal } from './remote-run/research-remote-run-deps'
import { researchComputeRunsHere, runResearchComputeCommand } from './research-compute-transport'
import { noteHeldJobsGone } from './research-gpu-held-signals'
import {
  heldJobsAsListed,
  readResearchGpuHostBudget,
  SCHEDULER_TIMEOUT_MS,
  withHostLock
} from './research-gpu-scheduler'

// The person's release or cancel of one held job (`researchGpu.release|cancelHeld`).

export type HeldJobAction = 'release' | 'cancel'

/**
 * The person's release or cancel of one held job (`researchGpu.release|cancelHeld`; the method
 * checked who is asking). It is the server's own job, so it only runs inside orcad. The job must
 * still be held, as the person saw it (`expectedHash` is the hash of its `heldJobs` entry), so a
 * job is never released twice or cancelled after it started.
 */
export function actOnHeldResearchGpuJob(
  action: HeldJobAction,
  params: { jobId: string; expectedHash?: string }
): Promise<{ jobId: string; action: HeldJobAction; message: string }> {
  const targetId = LOCAL_EXECUTION_HOST_ID
  if (!researchComputeRunsHere(targetId)) {
    return Promise.reject(
      new ResearchRemoteRefusal(
        'Held jobs are released from Compute on this computer; only an Aster server decides for its own jobs here.'
      )
    )
  }
  return withHostLock(targetId, async () => {
    const read = await readResearchGpuHostBudget(targetId, true)
    if (read.status === 'error') {
      throw new ResearchRemoteRefusal(`The queue could not be read: ${read.message}`)
    }
    const held = read.budget
      ? heldJobsAsListed(read.budget).find((job) => job.jobId === params.jobId)
      : undefined
    if (!held) {
      throw new ResearchRecordChangedError(`Job ${params.jobId}`)
    }
    requireUnchangedRecord(params.expectedHash, held, `Job ${params.jobId}`)
    const command =
      action === 'release'
        ? buildSlurmReleaseCommand([params.jobId])
        : buildSlurmCancelCommand(params.jobId)
    const result = await runResearchComputeCommand(targetId, true, command, SCHEDULER_TIMEOUT_MS)
    const said = result.status === 'ok' ? result.stdout.trim() : ''
    if (result.status !== 'ok' || /error|invalid/i.test(said)) {
      throw new ResearchRemoteRefusal(
        `SLURM did not ${action} job ${params.jobId}: ${result.status === 'error' ? result.message : said || 'no answer'}`
      )
    }
    noteHeldJobsGone(targetId, [params.jobId])
    return {
      jobId: params.jobId,
      action,
      message:
        action === 'release' ? `Released job ${params.jobId}.` : `Cancelled job ${params.jobId}.`
    }
  })
}
