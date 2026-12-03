import { randomBytes } from 'node:crypto'
import type { z } from 'zod'
import type {
  ResearchRunWatchCreated,
  ResearchRunWatchSummary
} from '../../shared/research/research-run-agent-status'
import { parseResearchRunName } from '../../shared/research/research-run-reference'
import {
  isResearchJobWatch,
  type ResearchRunWatch,
  type ResearchWatch
} from '../../shared/research/research-run-watch'
import {
  assertResearchWatchConditionsFit,
  formatResearchWatchCondition,
  parseResearchWatchConditions
} from '../../shared/research/research-run-watch-conditions'
import type {
  ResearchRunWatchCancelParams,
  ResearchRunWatchListParams,
  ResearchRunWatchParams
} from '../../shared/rpc-contract/research-run-params'
import { createResearchJobWatch } from './research-job-watch-api'
import { readResearchRunFiles } from './research-run-files'
import { researchRunDir, resolveResearchRun } from './research-run-resolve'
import { readResearchRunWatches, updateResearchRunWatches } from './research-run-watch-store'
import { forgetResearchWatchCaches } from './research-run-watch-service'
import {
  researchWatchOwnerFrom,
  researchWatchOwnerWarnings,
  saveNewResearchWatch,
  summarizeResearchRunWatch
} from './research-watch-records'

// Why re-exported: Run status and the IPC list read summaries from here.
export { summarizeResearchRunWatch }

export async function createResearchRunWatch(
  params: z.infer<typeof ResearchRunWatchParams>
): Promise<ResearchRunWatchCreated> {
  if (Boolean(params.run) === Boolean(params.job)) {
    throw new Error('Pass exactly one of --run <experiment>/<run-id> or --job <slurm-job-id>.')
  }
  if (params.job) {
    return createResearchJobWatch(params, params.job)
  }
  const run = params.run ?? ''
  const parsed = parseResearchWatchConditions(params.on)
  assertResearchWatchConditionsFit(parsed, 'run')
  const conditions = parsed.map(formatResearchWatchCondition)
  const { location, hostLabel } = await resolveResearchRun({ ...params, run })
  const read = await readResearchRunFiles(location, {
    metricsFrom: 'tail',
    logFrom: 'tail',
    maxBytes: 0,
    statOnly: true
  })
  if (!read.ok) {
    throw new Error(`Could not read the Run: ${read.message}`)
  }
  if (!read.read.manifest) {
    throw new Error(
      `No run.json in ${researchRunDir(location, read.read.recordRoot)}. Check --run and --project.`
    )
  }
  const notify = params.notify ?? 'self'
  const owner = notify === 'self' ? researchWatchOwnerFrom(params) : null
  const warnings = researchWatchOwnerWarnings(notify, owner)
  const now = new Date().toISOString()
  const metricsSize = read.read.metrics.stat?.size ?? 0
  const logStat = read.read.log.stat
  const watch: ResearchRunWatch = {
    id: `w-${randomBytes(5).toString('hex')}`,
    createdAt: now,
    run: { ...location, hostLabel },
    conditions,
    notify,
    message: params.message?.trim() || null,
    owner,
    state: 'active',
    endedAt: null,
    // Metric history counts (a threshold already met fires at once); log matches only new lines.
    metricsCursor: {
      offset: Math.max(0, metricsSize - 4 * 1024 * 1024),
      size: read.read.metrics.stat?.size ?? null,
      mtimeMs: read.read.metrics.stat?.mtimeMs ?? null
    },
    logCursor: {
      offset: logStat?.size ?? 0,
      size: logStat?.size ?? null,
      mtimeMs: logStat?.mtimeMs ?? null
    },
    lastProgressAt: now,
    lastCheckedAt: null,
    lastError: null,
    lastMetrics: null,
    runState: null,
    fired: []
  }
  await saveNewResearchWatch(watch)
  return { watch: summarizeResearchRunWatch(watch), warnings }
}

function matchesListFilter(
  watch: ResearchWatch,
  name: { experiment: string; runId: string } | null,
  jobId: string | undefined
): boolean {
  if (isResearchJobWatch(watch)) {
    return !name && (!jobId || watch.job.jobId === jobId)
  }
  return (
    !jobId &&
    (!name || (watch.run.experiment === name.experiment && watch.run.runId === name.runId))
  )
}

export async function listResearchRunWatches(
  params: z.infer<typeof ResearchRunWatchListParams>
): Promise<{ watches: ResearchRunWatchSummary[] }> {
  const name = params.run ? parseResearchRunName(params.run) : null
  const document = await readResearchRunWatches()
  return {
    watches: document.watches
      .filter((watch) => params.all || watch.state === 'active')
      .filter((watch) => matchesListFilter(watch, name, params.job?.trim()))
      .map(summarizeResearchRunWatch)
  }
}

export async function cancelResearchRunWatch(
  params: z.infer<typeof ResearchRunWatchCancelParams>
): Promise<{ watch: ResearchRunWatchSummary }> {
  const found: { watch: ResearchWatch | null } = { watch: null }
  await updateResearchRunWatches((document) => ({
    ...document,
    watches: document.watches.map((watch) => {
      if (watch.id !== params.id) {
        return watch
      }
      found.watch =
        watch.state === 'active'
          ? { ...watch, state: 'cancelled', endedAt: new Date().toISOString() }
          : watch
      return found.watch
    })
  }))
  if (!found.watch) {
    throw new Error(`No watch ${params.id}. List them with: research watch list --all`)
  }
  forgetResearchWatchCaches(params.id)
  return { watch: summarizeResearchRunWatch(found.watch) }
}
