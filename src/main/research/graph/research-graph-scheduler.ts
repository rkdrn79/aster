import type { GraphOwner, GraphRecord } from '../../../research-harness/research-graph-schema.mjs'
import { DEFAULT_AGENT_SLOTS } from '../../../research-harness/research-graph-schema.mjs'
import { deriveStates, graphState } from '../../../research-harness/research-graph-state.mjs'
import {
  newResearchGraphSchedule,
  type ResearchGraphSchedule,
  type ResearchGraphScheduleDocument
} from '../../../shared/research/research-graph-schedule'
import type { ResearchWatchOwner } from '../../../shared/research/research-run-watch'
import {
  openAgentAttempts,
  openGpus,
  ResearchGraphAdvance,
  type GraphPassBudget,
  type ResearchGraphAdvanceDeps
} from './research-graph-advance'
import {
  flushGraphWakes,
  graphEvents,
  queueGraphEvents,
  type GraphWakeDeps
} from './research-graph-wake'

// The host's graph scheduler: every pass reads the graphs it was asked to run, advances each one
// within the host's slots and wakes each chat once. It runs in orcad and in the desktop's main
// process the way watches do, and its only memory is the graph files and the schedule list, so a
// restart picks up exactly where the last pass left off.

/** Ended schedules are forgotten after a week. */
const ENDED_KEEP_MS = 7 * 24 * 60 * 60_000

export type ResearchGraphSchedulerDeps = {
  now: () => Date
  store: {
    read: () => Promise<ResearchGraphScheduleDocument>
    update: (
      mutate: (current: ResearchGraphScheduleDocument) => ResearchGraphScheduleDocument
    ) => Promise<ResearchGraphScheduleDocument>
  }
  advance: ResearchGraphAdvanceDeps
  /** Free GPUs on a server now (`aster gpu status`); null when nothing says. */
  gpuStatus: (server: string | null) => Promise<number | null>
  /** Agents this host runs for graphs at once. */
  agentSlots: () => number
  wake: () => GraphWakeDeps
}

export type ResearchGraphScheduler = {
  pass: () => Promise<void>
  track: (input: {
    project: string
    graphId: string
    owner: ResearchWatchOwner | null
  }) => Promise<ResearchGraphSchedule>
  /** Whether a graph has work out or ready, so an idle host should not exit. */
  keepsHostBusy: () => boolean
}

export function scheduleKey(schedule: Pick<ResearchGraphSchedule, 'project' | 'graphId'>): string {
  return `${schedule.project}\u0000${schedule.graphId}`
}

/** The chat a graph wakes: whoever tracked it, else the chat that defined it. */
export function ownerFromGraph(owner: GraphOwner | null): ResearchWatchOwner | null {
  if (!owner?.sessionId && !owner?.paneKey && !owner?.terminalHandle) {
    return null
  }
  return {
    terminalHandle: owner.terminalHandle ?? null,
    paneKey: owner.paneKey ?? null,
    agentSessionId: owner.sessionId ?? null
  }
}

export function createResearchGraphScheduler(
  deps: ResearchGraphSchedulerDeps
): ResearchGraphScheduler {
  let busy = false

  async function advanceAll(
    schedules: ResearchGraphSchedule[],
    now: Date
  ): Promise<{
    updated: ResearchGraphSchedule[]
    records: Map<ResearchGraphSchedule, GraphRecord | null>
  }> {
    const read = new Map<ResearchGraphSchedule, GraphRecord | null>()
    const errors = new Map<ResearchGraphSchedule, string>()
    for (const schedule of schedules) {
      try {
        read.set(schedule, await deps.advance.readGraph(schedule.project, schedule.graphId))
      } catch (error) {
        read.set(schedule, null)
        errors.set(schedule, error instanceof Error ? error.message : String(error))
      }
    }
    const loaded = [...read.values()].filter((record): record is GraphRecord => record !== null)
    const gpuOpen = new Map<string, number>()
    for (const held of loaded.map(openGpus)) {
      held.forEach((count, server) => gpuOpen.set(server, (gpuOpen.get(server) ?? 0) + count))
    }
    const budget: GraphPassBudget = {
      agentFree:
        deps.agentSlots() - loaded.reduce((sum, record) => sum + openAgentAttempts(record), 0),
      gpuFree: new Map(),
      gpuOpen,
      gpuStatus: deps.gpuStatus
    }
    const records = new Map<ResearchGraphSchedule, GraphRecord | null>()
    const updated: ResearchGraphSchedule[] = []
    for (const schedule of schedules) {
      const record = read.get(schedule) ?? null
      if (!record) {
        const missing = /no graph/i.test(errors.get(schedule) ?? '')
        const next = {
          ...schedule,
          lastPassAt: now.toISOString(),
          lastError: (errors.get(schedule) ?? 'unreadable').slice(0, 400),
          ...(missing ? { state: 'ended' as const, endedAt: now.toISOString() } : {})
        }
        records.set(next, null)
        updated.push(next)
        continue
      }
      let current = record
      let stuck: string[] = []
      let lastError: string | null = null
      if (schedule.state === 'active') {
        try {
          const result = await new ResearchGraphAdvance(
            deps.advance,
            schedule.project,
            record,
            now,
            budget
          ).run()
          current = result.record
          stuck = result.stuckFlagged
        } catch (error) {
          lastError = (error instanceof Error ? error.message : String(error)).slice(0, 400)
        }
      }
      const { events, seen, seenGraph } = graphEvents(schedule, current, now, stuck)
      const ended = ['done', 'cancelled'].includes(seenGraph)
      const next: ResearchGraphSchedule = {
        ...schedule,
        seen,
        seenGraph,
        pending: queueGraphEvents(schedule.pending, events),
        lastPassAt: now.toISOString(),
        lastError,
        ...(ended && schedule.state === 'active'
          ? { state: 'ended' as const, endedAt: now.toISOString() }
          : {})
      }
      records.set(next, current)
      updated.push(next)
    }
    return { updated, records }
  }

  async function pass(): Promise<void> {
    const now = deps.now()
    const document = await deps.store.read()
    const working = document.schedules.filter(
      (schedule) => schedule.state === 'active' || schedule.pending.length
    )
    // Why: a host with no graph writes nothing, so an idle pass never creates the schedule file.
    if (!working.length) {
      busy = false
      return
    }
    const { updated, records } = await advanceAll(working, now)
    busy = updated.some((schedule) => {
      const record = records.get(schedule) ?? null
      return (
        schedule.state === 'active' &&
        record !== null &&
        graphState(record, deriveStates(record)) === 'running'
      )
    })
    const flushed = await flushGraphWakes(updated, records, now, deps.wake())
    const byKey = new Map(flushed.map((schedule) => [scheduleKey(schedule), schedule]))
    const startedAt = new Map(working.map((schedule) => [scheduleKey(schedule), schedule.addedAt]))
    await deps.store.update((current) => ({
      ...current,
      schedules: current.schedules
        .map((schedule) => {
          const mine = byKey.get(scheduleKey(schedule))
          // Why: a track that landed during this pass (a re-track) is newer than what the pass saw.
          return mine && startedAt.get(scheduleKey(schedule)) === schedule.addedAt ? mine : schedule
        })
        .filter(
          (schedule) =>
            schedule.state === 'active' ||
            schedule.pending.length > 0 ||
            now.getTime() - Date.parse(schedule.endedAt ?? schedule.addedAt) < ENDED_KEEP_MS
        )
    }))
  }

  async function track(input: {
    project: string
    graphId: string
    owner: ResearchWatchOwner | null
  }): Promise<ResearchGraphSchedule> {
    const now = deps.now()
    let tracked: ResearchGraphSchedule | null = null
    await deps.store.update((current) => {
      const existing = current.schedules.find(
        (schedule) => scheduleKey(schedule) === scheduleKey(input)
      )
      tracked = existing
        ? {
            ...existing,
            state: 'active',
            endedAt: null,
            owner: input.owner ?? existing.owner,
            addedAt: now.toISOString()
          }
        : newResearchGraphSchedule({ ...input, now })
      return {
        ...current,
        schedules: [...current.schedules.filter((schedule) => schedule !== existing), tracked]
      }
    })
    return tracked!
  }

  return { pass, track, keepsHostBusy: () => busy }
}

export const DEFAULT_GRAPH_AGENT_SLOTS = DEFAULT_AGENT_SLOTS
