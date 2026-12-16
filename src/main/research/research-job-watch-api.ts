import { randomBytes } from 'node:crypto'
import type { z } from 'zod'
import type { ResearchRunWatchCreated } from '../../shared/research/research-run-agent-status'
import { researchWatchJobState } from '../../shared/research/research-job-watch'
import { normalizeResearchWatchJobId } from '../../shared/research/research-job-watch-slurm'
import type { ResearchJobWatch } from '../../shared/research/research-run-watch'
import {
  assertResearchWatchConditionsFit,
  formatResearchWatchCondition,
  parseResearchWatchConditions
} from '../../shared/research/research-run-watch-conditions'
import type { ResearchRunWatchParams } from '../../shared/rpc-contract/research-run-params'
import { findResearchSshServer } from './research-gpu-agent-api'
import { localGpuServer, missingGpuServerMessage } from './research-gpu-local-server'
import { readResearchJobSeed } from './research-job-watch-check'
import {
  researchWatchOwnerFrom,
  researchWatchOwnerWarnings,
  saveNewResearchWatch,
  summarizeResearchRunWatch
} from './research-watch-records'

export type BuiltResearchWatch<W> = { watch: W; warnings: string[] }

async function resolveJobHost(
  server: string | undefined
): Promise<{ targetId: string | null; hostLabel: string | null }> {
  if (!server) {
    return { targetId: null, hostLabel: null }
  }
  const target = findResearchSshServer(server)
  if (target) {
    return { targetId: target.id, hostLabel: target.label }
  }
  const here = await localGpuServer(server)
  if (here) {
    return { targetId: null, hostLabel: null }
  }
  throw new Error(await missingGpuServerMessage(server))
}

/** `research watch --job`: a plain SLURM job on this host or an SSH host Aster knows. */
export async function createResearchJobWatch(
  params: z.infer<typeof ResearchRunWatchParams>,
  jobText: string
): Promise<ResearchRunWatchCreated> {
  const built = await buildResearchJobWatch(params, jobText)
  const { watch, reused } = await saveNewResearchWatch(built.watch)
  return {
    watch: summarizeResearchRunWatch(watch),
    warnings: built.warnings,
    ...(reused ? { reused } : {})
  }
}

/** The watch for one job, read from SLURM but not saved yet (a sweep saves its members together). */
export async function buildResearchJobWatch(
  params: z.infer<typeof ResearchRunWatchParams>,
  jobText: string
): Promise<BuiltResearchWatch<ResearchJobWatch>> {
  const parsed = parseResearchWatchConditions(params.on)
  assertResearchWatchConditionsFit(parsed, 'job')
  const conditions = parsed.map(formatResearchWatchCondition)
  const jobId = normalizeResearchWatchJobId(jobText)
  const host = await resolveJobHost(params.server)
  const seed = await readResearchJobSeed(host.targetId, jobId)
  if (!seed.job) {
    throw new Error(
      `SLURM does not know job ${jobId}${host.hostLabel ? ` on ${host.hostLabel}` : ' on this host'}. Check the id${
        host.targetId === null ? ', or pass --server <name> for a job on another host' : ''
      }.`
    )
  }
  const notify = params.notify ?? 'self'
  const owner = notify === 'self' ? researchWatchOwnerFrom(params) : null
  const warnings = researchWatchOwnerWarnings(notify, owner)
  const needsLog = parsed.some((entry) => entry.kind === 'log' || entry.kind === 'stall')
  if (needsLog && !seed.stdoutPath) {
    warnings.push(
      'SLURM did not report a readable StdOut path for this job, so log: and stall: conditions cannot fire.'
    )
  }
  const now = new Date().toISOString()
  const watch: ResearchJobWatch = {
    kind: 'job',
    id: `w-${randomBytes(5).toString('hex')}`,
    createdAt: now,
    job: {
      targetId: host.targetId,
      hostLabel: host.hostLabel,
      jobId,
      name: seed.name?.slice(0, 200) ?? null,
      stdoutPath: seed.stdoutPath,
      workDir: seed.workDir
    },
    conditions,
    notify,
    message: params.message?.trim() || null,
    owner,
    state: 'active',
    endedAt: null,
    // Log matches only lines written after the watch; the tail is for the wake message.
    logCursor: { offset: seed.logSize ?? 0, size: seed.logSize, mtimeMs: null },
    lastProgressAt: now,
    lastCheckedAt: null,
    lastError: null,
    // Seen now, so a job that then drops out of squeue (no accounting) reads as ended.
    jobState: researchWatchJobState(seed.job),
    logTail: seed.logTail,
    fired: []
  }
  return { watch, warnings }
}
