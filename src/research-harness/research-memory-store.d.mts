// Results are `unknown`: callers validate them with the schemas in shared/research/research-memory.ts.

/** The person's approve, reject or defer on a memory candidate. */
export function decideMemory(
  projectPath: string,
  input: {
    id: string
    decision: 'approved' | 'rejected' | 'deferred'
    reason?: string | null
    note?: string | null
    by: 'user'
  },
  options?: { now?: Date }
): Promise<unknown>

/** The person's edit of a record's summary, pin or keep flag. */
export function editMemory(
  projectPath: string,
  input: { id: string; summary?: string; pinned?: boolean; keep?: boolean },
  options?: { now?: Date }
): Promise<unknown>

/** The person's retirement of a record, kept in history. */
export function retireMemory(
  projectPath: string,
  input: { id: string; reason?: string },
  options?: { now?: Date }
): Promise<unknown>

/** The person's undo of a retire: the record goes back to memory as it was. */
export function restoreMemory(projectPath: string, input: { id: string }): Promise<unknown>

/** An agent's proposal; claims and decisions wait for the person, the rest may be remembered at once. */
export function proposeMemory(
  projectPath: string,
  input: {
    type: string
    summary: string
    tags?: string[]
    scope?: string | null
    source?: string | null
    replaces?: string | null
  },
  options?: { now?: Date; env?: Record<string, string | undefined> }
): Promise<unknown>
