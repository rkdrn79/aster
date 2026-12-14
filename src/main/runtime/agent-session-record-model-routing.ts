import {
  isAgentSessionModelRouting,
  type AgentSessionModelRouting
} from '../../shared/agent-session-model-routing'
import type { AgentSessionRecord } from '../../shared/agent-session-record'

/**
 * Sets or clears the model routing on one record. Unfenced on purpose, like the conversation name:
 * the routing is a durable note about the chat, so writing it never contends with the writer lease.
 */
export function setAgentSessionRecordModelRouting(
  record: AgentSessionRecord,
  routing: AgentSessionModelRouting | null,
  now: number
): AgentSessionRecord {
  if (routing !== null && !isAgentSessionModelRouting(routing)) {
    throw new Error('invalid model routing')
  }
  if (routing === null) {
    if (record.routing === undefined) {
      return record
    }
    const { routing: _removed, ...rest } = record
    return { ...rest, updatedAt: now }
  }
  return { ...record, routing, updatedAt: now }
}

/** What a record store offers for notes: the one write. */
type NoteStore = {
  mutateNote: (
    sessionId: string,
    apply: (record: AgentSessionRecord) => AgentSessionRecord
  ) => Promise<AgentSessionRecord>
}

export function writeAgentSessionModelRouting(
  store: NoteStore,
  sessionId: string,
  routing: AgentSessionModelRouting | null
): Promise<AgentSessionRecord> {
  return store.mutateNote(sessionId, (record) =>
    setAgentSessionRecordModelRouting(record, routing, Date.now())
  )
}

/**
 * Writes `next` only when the record still holds the routing at `expectedIndex`, so two failures
 * observed for one chat cannot both advance the chain. Resolves to whether it wrote.
 */
export async function advanceAgentSessionModelRouting(
  store: NoteStore,
  sessionId: string,
  expectedIndex: number,
  next: AgentSessionModelRouting
): Promise<boolean> {
  let wrote = false
  await store.mutateNote(sessionId, (current) => {
    if (current.routing?.index !== expectedIndex) {
      return current
    }
    wrote = true
    return setAgentSessionRecordModelRouting(current, next, Date.now())
  })
  return wrote
}
