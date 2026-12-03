import type { z } from 'zod'
import type { ResearchRunWatchSummary } from '../../shared/research/research-run-agent-status'
import { formatResearchRunName } from '../../shared/research/research-run-reference'
import {
  isResearchJobWatch,
  type ResearchWatch,
  type ResearchWatchOwner
} from '../../shared/research/research-run-watch'
import type { ResearchRunWatchParams } from '../../shared/rpc-contract/research-run-params'
import { updateResearchRunWatches } from './research-run-watch-store'
import { researchWatchLastCheckedAt, runResearchRunWatchPass } from './research-run-watch-service'

const MAX_ACTIVE_WATCHES = 200

function ownerLabel(owner: ResearchWatchOwner | null): string | null {
  if (!owner) {
    return null
  }
  if (owner.agentSessionId) {
    return `chat ${owner.agentSessionId}`
  }
  return owner.terminalHandle
    ? `terminal ${owner.terminalHandle}`
    : owner.paneKey
      ? `pane ${owner.paneKey}`
      : null
}

function watchTarget(
  watch: ResearchWatch
): Pick<ResearchRunWatchSummary, 'kind' | 'run' | 'job' | 'targetId' | 'host' | 'projectPath'> {
  if (isResearchJobWatch(watch)) {
    const { job } = watch
    return {
      kind: 'job',
      run: `job ${job.jobId}`,
      job: { jobId: job.jobId, name: job.name, state: watch.jobState, stdoutPath: job.stdoutPath },
      targetId: job.targetId,
      host: job.hostLabel ?? job.targetId ?? 'local',
      projectPath: job.workDir ?? ''
    }
  }
  return {
    kind: 'run',
    run: formatResearchRunName(watch.run),
    job: null,
    targetId: watch.run.targetId,
    host: watch.run.hostLabel ?? (watch.run.targetId ? watch.run.targetId : 'local'),
    projectPath: watch.run.projectPath
  }
}

export function summarizeResearchRunWatch(watch: ResearchWatch): ResearchRunWatchSummary {
  return {
    id: watch.id,
    ...watchTarget(watch),
    conditions: watch.conditions,
    notify: watch.notify,
    owner: ownerLabel(watch.owner),
    message: watch.message,
    state: watch.state,
    createdAt: watch.createdAt,
    endedAt: watch.endedAt,
    lastCheckedAt: researchWatchLastCheckedAt(watch.id),
    lastError: watch.lastError,
    fired: watch.fired.map(({ condition, implicit, firedAt, evidence, delivery }) => ({
      condition,
      implicit,
      firedAt,
      evidence,
      delivery
    }))
  }
}

export function researchWatchOwnerFrom(
  params: z.infer<typeof ResearchRunWatchParams>
): ResearchWatchOwner | null {
  const owner: ResearchWatchOwner = {
    terminalHandle: params.owner?.terminalHandle ?? null,
    paneKey: params.owner?.paneKey ?? null,
    agentSessionId: params.owner?.agentSessionId ?? null
  }
  return owner.terminalHandle || owner.paneKey || owner.agentSessionId ? owner : null
}

/** Appends a new watch and checks it right away. */
export async function saveNewResearchWatch(watch: ResearchWatch): Promise<void> {
  await updateResearchRunWatches((document) => {
    if (document.watches.filter((entry) => entry.state === 'active').length >= MAX_ACTIVE_WATCHES) {
      throw new Error(`There are already ${MAX_ACTIVE_WATCHES} active watches. Cancel some first.`)
    }
    return { ...document, watches: [...document.watches, watch] }
  })
  void runResearchRunWatchPass()
}

export function researchWatchOwnerWarnings(
  notify: 'self' | 'none',
  owner: ResearchWatchOwner | null
): string[] {
  return notify === 'self' && !owner
    ? [
        'This shell has no Aster terminal or chat identity, so no agent will be woken; a desktop notification is still sent.'
      ]
    : []
}

/** `--server` as gpu submit takes it: an SSH host on the desktop, or this server inside orcad. */
