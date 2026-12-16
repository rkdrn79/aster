// Watches of a chat whose tab was closed, for the parked wake-up suites.

import {
  researchJobWatchSchema,
  type ResearchJobWatch,
  type ResearchWatchEvent,
  type ResearchWatchOwner,
  type ResearchWatchSweep
} from '../../shared/research/research-run-watch'

export const PARKED_NOW = new Date('2026-12-14T10:00:00.000Z')
export const MIN = 60_000
export const HOUR = 60 * MIN
export const DAY = 24 * HOUR
export const PROJECT = '/srv/lab/project'

export function at(offsetMs: number, now: Date = PARKED_NOW): string {
  return new Date(now.getTime() + offsetMs).toISOString()
}

export function chatOwner(agentSessionId: string): ResearchWatchOwner {
  return { terminalHandle: null, paneKey: null, agentSessionId }
}

export function sweepOf(id: string, size: number): ResearchWatchSweep {
  return { id, until: ['all-exit'], size }
}

type EventOptions = {
  firedMs?: number
  state?: ResearchWatchEvent['delivery']['state']
  detail?: string | null
  parkedMs?: number
  notifiedMs?: number
}

export function watchEvent(options: EventOptions = {}): ResearchWatchEvent {
  const firedAt = at(options.firedMs ?? -MIN)
  const state = options.state ?? 'pending'
  return {
    condition: 'exit',
    implicit: true,
    firedAt,
    evidence: 'SLURM job ended',
    runState: { execution: null, executionSource: 'slurm', job: null, jobReason: null },
    lastMetrics: null,
    notifiedAt: firedAt,
    delivery: {
      state,
      attempts: state === 'pending' ? 0 : 1,
      lastAttemptAt: null,
      deliveredAt: null,
      detail: options.detail ?? null,
      ...(state === 'parked'
        ? {
            parked: {
              reason: 'owner-closed' as const,
              at: at(options.parkedMs ?? options.firedMs ?? -MIN),
              notifiedAt: options.notifiedMs === undefined ? null : at(options.notifiedMs)
            }
          }
        : {})
    }
  }
}

type WatchOptions = {
  jobId: string
  owner: ResearchWatchOwner | null
  fired?: ResearchWatchEvent[]
  /** Running jobs keep their watch active; ended ones closed it. */
  running?: boolean
  sweep?: ResearchWatchSweep
  workDir?: string | null
}

export function chatJobWatch(options: WatchOptions): ResearchJobWatch {
  const running = options.running ?? false
  return researchJobWatchSchema.parse({
    kind: 'job',
    id: `w-job${options.jobId.padStart(4, '0')}`,
    createdAt: at(-2 * HOUR),
    conditions: ['exit'],
    notify: 'self',
    message: null,
    owner: options.owner,
    state: running ? 'active' : 'done',
    endedAt: running ? null : at(-MIN),
    ...(options.sweep ? { sweep: options.sweep } : {}),
    logCursor: { offset: 0, size: null, mtimeMs: null },
    lastProgressAt: at(-MIN),
    lastCheckedAt: null,
    lastError: null,
    fired: options.fired ?? [],
    job: {
      targetId: null,
      hostLabel: null,
      jobId: options.jobId,
      name: `score-${options.jobId}`,
      stdoutPath: null,
      workDir: options.workDir === undefined ? PROJECT : options.workDir
    },
    jobState: {
      state: running ? 'running' : 'completed',
      rawState: running ? 'RUNNING' : 'COMPLETED',
      reason: null,
      exitCode: running ? null : 0,
      signal: null,
      startedAt: null,
      endedAt: null,
      elapsed: '00:10:00'
    },
    logTail: []
  })
}
