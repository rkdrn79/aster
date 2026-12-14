// What the chip row above the composer counts: the chat's subagents, its background tasks and the
// research watches that wake it. Pure functions over data the chat already holds, so a chip and the
// panel it opens read one source.

import type { AgentSessionBackgroundTask } from '../../../../shared/agent-session-wire'
import type { AgentChildWorkView } from '../../../../shared/agent-status-child-work-view'
import { isLiveChildWork } from '../../../../shared/agent-status-child-work-liveness'
import type { NativeChatSubagentState } from '../../../../shared/native-chat-types'
import type { ResearchRunWatchSummary } from '../../../../shared/research/research-run-agent-status'
import type { StructuredAgentSubagentRoster } from '../../../../shared/structured-agent-session-subagent-roster'
import type { StructuredSessionBackgroundTasksView } from '../../../../shared/structured-session-background-tasks-view'
import type { Tab } from '../../../../shared/tab-types'
import type { NativeChatOrchestrationWorker } from './native-chat-orchestration-workers'

export type WorkerState = 'working' | 'waiting' | 'failed' | 'done'

/** One dot for a chip, by what needs a reader most: a failure, then a wait on a person, then work in
 *  flight; `watching` is work that only checks now and then, so it does not pulse. */
export type WorkerDot = 'failed' | 'waiting' | 'working' | 'watching'

export type WorkerChipKind = 'subagents' | 'tasks' | 'watches'

/** The chips that open a panel of their own; the tasks chip opens the background-tasks strip's list. */
export type WorkerPanelKind = Exclude<WorkerChipKind, 'tasks'>

export type WorkerChip = {
  kind: WorkerChipKind
  count: number
  /** Some running work is not listed, so `count` is a floor. */
  atLeast: boolean
  dot: WorkerDot
}

export type SubagentWorker = {
  /** Unique across sources, so React and the open-panel state can key on it. */
  key: string
  label: string
  state: WorkerState
  live: boolean
  tokens?: number
  /** The transcript roster id whose rows carry this subagent's steps. */
  rosterAgentId: string | null
  /** The newest thing the host says it is doing (a tool), when it says. */
  activity: string | null
  /** Its last words, when the host says them without the transcript. */
  answer: string | null
  /** An independent Aster worker's own chat tab, for drilling in. */
  tab: Tab | null
  settledAt: number | null
  /** The provider id a Stop names, when the host can stop it. */
  stopId: string | null
}

export type TaskSummary = { count: number; atLeast: boolean; dot: WorkerDot }

export type ChatWatch = {
  id: string
  /** `<experiment>/<run>` or `job <id>`. */
  target: string
  host: string
  conditions: string[]
  lastCheckedAt: string | null
  lastError: string | null
  message: string | null
  /** The newest event the watch fired, with its evidence. */
  lastFired: { condition: string; firedAt: string; evidence: string } | null
}

const SUBAGENT_STATES: Record<NativeChatSubagentState, WorkerState> = {
  working: 'working',
  idle: 'done',
  completed: 'done',
  stopped: 'done',
  failed: 'failed',
  unverifiable: 'failed'
}

function isSubagentKind(kind: AgentSessionBackgroundTask['kind']): boolean {
  return kind === 'agent' || kind === 'workflow'
}

function childState(child: Pick<AgentChildWorkView, 'state'>): WorkerState {
  switch (child.state) {
    case 'waiting':
      return 'waiting'
    case 'blocked':
    case 'unverifiable':
      return 'failed'
    case 'done':
    case 'idle':
      return 'done'
    case 'working':
    case 'monitoring':
      return 'working'
  }
}

function operationLine(child: Pick<AgentChildWorkView, 'operation'>): string | null {
  const operation = child.operation
  return operation ? [operation.toolName, operation.input].filter(Boolean).join(' ') : null
}

/** Subagents from every place the chat knows them, once each: the transcript roster, the host's live
 *  agent children (which win on state for a subagent both name) and independent Aster workers. */
export function subagentWorkers(sources: {
  roster?: StructuredAgentSubagentRoster
  backgroundTasks: Pick<StructuredSessionBackgroundTasksView, 'children' | 'tasks'>
  workers?: readonly NativeChatOrchestrationWorker[]
  /** Only an explicit `true` offers a Stop: a Stop the host cannot target reports nothing cancelled. */
  supportsTaskStop?: boolean
}): SubagentWorker[] {
  const found = new Map<string, SubagentWorker>()
  for (const { entry } of sources.roster?.values() ?? []) {
    const state = SUBAGENT_STATES[entry.state]
    found.set(entry.id, {
      key: `roster:${entry.id}`,
      label: entry.label,
      state,
      live: state === 'working',
      ...(entry.tokens === undefined ? {} : { tokens: entry.tokens }),
      rosterAgentId: entry.id,
      activity: null,
      answer: null,
      tab: null,
      settledAt: entry.settledAt ?? null,
      stopId: null
    })
  }
  const children = sources.backgroundTasks.children
  if (children) {
    for (const child of children) {
      if (!isSubagentKind(child.kind) || child.membership !== 'live' || !isLiveChildWork(child)) {
        continue
      }
      const state = childState(child)
      const held = child.providerId ? found.get(child.providerId) : undefined
      const label = child.name?.trim() || child.description?.trim() || held?.label || 'Subagent'
      found.set(child.providerId ?? child.id, {
        key: held?.key ?? `child:${child.id}`,
        label: held?.label ?? label,
        state,
        live: state !== 'done' && state !== 'failed',
        ...((child.totalTokens ?? held?.tokens) === undefined
          ? {}
          : { tokens: child.totalTokens ?? held?.tokens }),
        rosterAgentId: held?.rosterAgentId ?? null,
        activity: operationLine(child),
        answer: child.lastMessage ?? null,
        tab: null,
        settledAt: null,
        stopId:
          sources.supportsTaskStop === true && child.stoppable && state !== 'done'
            ? (child.providerId ?? null)
            : null
      })
    }
  } else {
    for (const task of sources.backgroundTasks.tasks) {
      if (!isSubagentKind(task.kind) || found.has(task.id)) {
        continue
      }
      found.set(task.id, {
        key: `task:${task.id}`,
        label: task.description?.trim() || task.name?.trim() || 'Subagent',
        state: 'working',
        live: true,
        rosterAgentId: null,
        activity: null,
        answer: null,
        tab: null,
        settledAt: null,
        stopId: sources.supportsTaskStop === true ? task.id : null
      })
    }
  }
  const workers: SubagentWorker[] = (sources.workers ?? []).map((worker) => {
    const state: WorkerState =
      worker.state === 'failed'
        ? 'failed'
        : worker.state === 'completed'
          ? 'done'
          : worker.state === 'waiting' || worker.state === 'blocked'
            ? 'waiting'
            : 'working'
    return {
      key: `worker:${worker.paneKey}`,
      label: worker.name,
      state,
      live: state === 'working' || state === 'waiting',
      rosterAgentId: null,
      activity: state === 'done' ? null : worker.activity,
      answer: state === 'done' ? worker.activity : null,
      tab: worker.tab,
      settledAt: worker.updatedAt,
      stopId: null
    }
  })
  return [...found.values(), ...workers]
}

const STATE_RANK: Record<WorkerState, number> = { waiting: 0, working: 1, failed: 2, done: 3 }

/** The panel's rows: everything live, then the few that settled last, so a final answer stays
 *  readable while the chip is up. */
export function panelSubagents(workers: readonly SubagentWorker[], recent = 3): SubagentWorker[] {
  const live = workers.filter((worker) => worker.live)
  const settled = workers
    .filter((worker) => !worker.live)
    .sort((left, right) => (right.settledAt ?? 0) - (left.settledAt ?? 0))
    .slice(0, recent)
  return [...live, ...settled].sort(
    (left, right) => STATE_RANK[left.state] - STATE_RANK[right.state]
  )
}

/** Running shells, monitors and other non-agent background work, from the host's child records or an
 *  older host's task rows. */
export function taskSummary(
  view: Pick<StructuredSessionBackgroundTasksView, 'show' | 'children' | 'tasks' | 'incomplete'>
): TaskSummary {
  if (!view.show) {
    return { count: 0, atLeast: false, dot: 'working' }
  }
  const rows = view.children
    ? view.children
        .filter(
          (child) =>
            !isSubagentKind(child.kind) &&
            child.membership === 'live' &&
            isLiveChildWork(child) &&
            child.state !== 'unverifiable'
        )
        .map((child) => ({ kind: child.kind, waiting: child.state === 'waiting' }))
    : view.tasks
        .filter((task) => !isSubagentKind(task.kind))
        .map((task) => ({ kind: task.kind, waiting: false }))
  const dot: WorkerDot = rows.some((row) => row.waiting)
    ? 'waiting'
    : rows.length > 0 && rows.every((row) => row.kind === 'monitor')
      ? 'watching'
      : 'working'
  return { count: rows.length, atLeast: view.incomplete, dot }
}

const WATCH_OWNER_CHAT = /^chat (\S+)$/

/** Active watches that wake this chat. A watch belongs to the chat whose session id its owner names. */
export function chatWatches(
  watches: readonly ResearchRunWatchSummary[],
  sessionId: string
): ChatWatch[] {
  return watches
    .filter(
      (watch) =>
        watch.state === 'active' &&
        watch.owner !== null &&
        WATCH_OWNER_CHAT.exec(watch.owner)?.[1] === sessionId
    )
    .map((watch) => {
      const fired = watch.fired.at(-1)
      return {
        id: watch.id,
        target: watch.run,
        host: watch.host,
        conditions: watch.conditions,
        lastCheckedAt: watch.lastCheckedAt,
        lastError: watch.lastError,
        message: watch.message,
        lastFired: fired
          ? { condition: fired.condition, firedAt: fired.firedAt, evidence: fired.evidence }
          : null
      }
    })
}

const DOT_RANK: Record<WorkerDot, number> = { failed: 0, waiting: 1, working: 2, watching: 3 }

function strongestDot(dots: readonly WorkerDot[]): WorkerDot {
  return dots.reduce((best, dot) => (DOT_RANK[dot] < DOT_RANK[best] ? dot : best), 'watching')
}

/** The chips to draw, in a fixed order; none when nothing is live. A subagent that failed or finished
 *  does not hold a chip: the transcript keeps its result. */
export function workerChips(sources: {
  subagents: readonly SubagentWorker[]
  tasks: TaskSummary
  watches: readonly ChatWatch[]
}): WorkerChip[] {
  const chips: WorkerChip[] = []
  const live = sources.subagents.filter((worker) => worker.live)
  if (live.length > 0) {
    chips.push({
      kind: 'subagents',
      count: live.length,
      atLeast: false,
      dot: strongestDot(live.map((worker) => (worker.state === 'waiting' ? 'waiting' : 'working')))
    })
  }
  if (sources.tasks.count > 0 || sources.tasks.atLeast) {
    chips.push({
      kind: 'tasks',
      count: sources.tasks.count,
      atLeast: sources.tasks.atLeast,
      dot: sources.tasks.dot
    })
  }
  if (sources.watches.length > 0) {
    chips.push({
      kind: 'watches',
      count: sources.watches.length,
      atLeast: false,
      dot: sources.watches.some((watch) => watch.lastError !== null) ? 'failed' : 'watching'
    })
  }
  return chips
}
