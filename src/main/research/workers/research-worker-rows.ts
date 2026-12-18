import { randomUUID } from 'node:crypto'
import type { HostWorkerLaunch, HostWorkerSessionState } from './research-host-worker-launch'
import {
  readResearchWorkerLedger,
  updateResearchWorkerLedger,
  type ResearchWorkerRow
} from './research-worker-ledger'

// The worker service's bookkeeping on the ledger (research-worker-ledger.ts): a row when a worker
// starts, its chat once it has one, and what its chat is doing as the host's chat record says.

/** A worker with no chat this long after it began never started. */
const START_GRACE_MS = 3 * 60_000

type RowChange = Pick<ResearchWorkerRow, 'state' | 'endedAt' | 'detail'>

export type NewWorkerRow = Pick<ResearchWorkerRow, 'kind' | 'label' | 'startedBy'> & {
  worktreeId: string | null
  subject: string
  served?: string | null
  parentSessionId?: string | null
  target?: string | null
}

export function createWorkerRows(deps: {
  now: () => number
  checkSession: (sessionId: string) => HostWorkerSessionState
}) {
  const { now } = deps
  /** Chats seen starting or working; the host stays up while any is. */
  const working = new Set<string>()
  const nowIso = (): string => new Date(now()).toISOString()

  function make(input: NewWorkerRow): ResearchWorkerRow {
    return {
      id: randomUUID(),
      kind: input.kind,
      state: 'starting',
      worktreeId: input.worktreeId,
      label: input.label,
      startedAt: nowIso(),
      endedAt: null,
      startedBy: input.startedBy,
      chat: null,
      detail: null,
      subject: input.subject,
      served: input.served ?? null,
      parentSessionId: input.parentSessionId ?? null,
      target: input.target ?? null
    }
  }

  async function add(project: string, row: ResearchWorkerRow): Promise<void> {
    await updateResearchWorkerLedger(project, (rows) => [...rows, row], now)
  }

  function change(
    project: string,
    id: string,
    update: (row: ResearchWorkerRow) => ResearchWorkerRow
  ): Promise<ResearchWorkerRow[]> {
    return updateResearchWorkerLedger(
      project,
      (rows) => rows.map((row) => (row.id === id ? update(row) : row)),
      now
    )
  }

  /** The row once its chat started or did not: records the chat or why there is none. */
  async function settle(project: string, id: string, launched: HostWorkerLaunch): Promise<void> {
    if (!launched.ok) {
      await change(project, id, (row) => ({
        ...row,
        state: 'failed',
        endedAt: nowIso(),
        detail: launched.reason.slice(0, 280)
      }))
      return
    }
    working.add(launched.sessionId)
    await change(project, id, (row) => ({
      ...row,
      state: 'working',
      chat: { sessionId: launched.sessionId, provider: launched.agent },
      detail: null
    }))
  }

  function nextState(row: ResearchWorkerRow, session: HostWorkerSessionState): RowChange {
    if (session.state === 'missing') {
      return row.chat === null && now() - Date.parse(row.startedAt) < START_GRACE_MS
        ? { state: row.state, endedAt: row.endedAt, detail: row.detail }
        : {
            state: row.chat === null ? 'failed' : 'done',
            endedAt: nowIso(),
            detail: row.chat === null ? 'The worker never started.' : null
          }
    }
    if (session.state === 'working') {
      return { state: 'working', endedAt: null, detail: null }
    }
    return session.outcome === 'failure'
      ? { state: 'failed', endedAt: null, detail: 'The last turn did not finish.' }
      : { state: 'idle', endedAt: null, detail: null }
  }

  /** Reads what each live chat of the project is doing into its row. */
  async function refresh(project: string): Promise<void> {
    const changes = new Map<string, RowChange>()
    for (const row of await readResearchWorkerLedger(project)) {
      if (row.endedAt !== null || !row.chat) {
        if (row.chat) {
          working.delete(row.chat.sessionId)
        }
        // A row with no chat that never started is closed after its grace.
        if (row.endedAt === null && !row.chat) {
          const next = nextState(row, { state: 'missing', outcome: null })
          if (next.state !== row.state) {
            changes.set(row.id, next)
          }
        }
        continue
      }
      const next = nextState(row, deps.checkSession(row.chat.sessionId))
      if (next.state === 'working') {
        working.add(row.chat.sessionId)
      } else {
        working.delete(row.chat.sessionId)
      }
      if (next.state !== row.state || next.endedAt !== row.endedAt || next.detail !== row.detail) {
        changes.set(row.id, next)
      }
    }
    if (changes.size) {
      await updateResearchWorkerLedger(
        project,
        (current) =>
          current.map((row) => {
            const next = changes.get(row.id)
            return next ? { ...row, ...next } : row
          }),
        now
      )
    }
  }

  return { make, add, change, settle, refresh, busy: (): boolean => working.size > 0 }
}
