// The chats this host's worker service started on its own (an art director): workers of the chat
// that asked, not chats a person follows, so their turns raise no phone push; the asking chat's
// own pushes still go out. Workers a person started (from the phone) keep theirs. Kept in memory
// from every ledger read and write (the service reads each project's ledger at start and every
// scan), because a push is decided at the commit that raised it, never after a disk read.

const sessions = new Set<string>()

type LedgerRowLike = {
  startedBy: 'person' | 'agent' | 'host'
  chat: { sessionId: string } | null
}

/** Remembers the agent-started workers among these ledger rows. */
export function noteResearchWorkerRows(rows: readonly LedgerRowLike[]): void {
  for (const row of rows) {
    if (row.chat && row.startedBy !== 'person') {
      sessions.add(row.chat.sessionId)
    }
  }
}

/** True for a chat this host started as a worker on its own. */
export function isResearchAgentWorkerSession(sessionId: string): boolean {
  return sessions.has(sessionId)
}

/** Test seam. */
export function forgetResearchAgentWorkerSessions(): void {
  sessions.clear()
}
