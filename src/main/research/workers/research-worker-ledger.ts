import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { localStatePaths } from '../../../research-harness/research-layout.mjs'
import {
  RESEARCH_WORKER_KINDS,
  RESEARCH_WORKER_STATES,
  type ResearchWorkerEntry
} from '../../../shared/research/research-inbox'
import { noteResearchWorkerRows } from './research-agent-worker-sessions'

// The worker ledger (docs/ASTER-MAC-OFF.md D2): every worker this host started for a project,
// kept in the project's git-ignored local state (`.aster/local/workers.json`), so Background
// tasks and the phone read one list (`researchWorkers.list`) whichever window started the work.
// Rows carry no agent text: a label the host built, ids and a one-line detail it wrote itself.

const KEEP_ENDED_MS = 7 * 24 * 60 * 60_000
const MAX_ROWS = 200

const rowSchema = z.object({
  id: z.string().min(1).max(200),
  kind: z.enum(RESEARCH_WORKER_KINDS),
  state: z.enum(RESEARCH_WORKER_STATES),
  worktreeId: z.string().max(600).nullable(),
  label: z.string().max(200),
  startedAt: z.string().max(64),
  endedAt: z.string().max(64).nullable(),
  startedBy: z.enum(['person', 'agent', 'host']),
  chat: z
    .object({ sessionId: z.string().min(1).max(200), provider: z.string().max(40).nullable() })
    .nullable(),
  detail: z.string().max(300).nullable(),
  /** What the worker serves, to keep one per figure: `art-director:<folder>/<slug>`. */
  subject: z.string().max(600).nullable().default(null),
  /** The ask it was started for (the careful record's `wantCritic`), when it has one. */
  served: z.string().max(64).nullable().default(null),
  /** The chat it works for (the agent that asked), which shows it as its worker. Null on a row an
   *  older host wrote and on one a person started. */
  parentSessionId: z.string().max(200).nullable().default(null),
  /** What it works on, project-relative: a figure as `<folder>/<slug>`. */
  target: z.string().max(600).nullable().default(null)
})
export type ResearchWorkerRow = z.infer<typeof rowSchema>

const documentSchema = z.object({
  schemaVersion: z.literal(1),
  workers: z.array(rowSchema).max(MAX_ROWS)
})

export function researchWorkerLedgerPath(project: string): string {
  return path.join(localStatePaths(project).root, 'workers.json')
}

const queues = new Map<string, Promise<unknown>>()

async function readRows(file: string): Promise<ResearchWorkerRow[]> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return []
    }
    throw error
  }
  // Why drop, not throw: the ledger is the host's own bookkeeping, and a file this build cannot
  // read must not stop a worker from starting.
  const parsed = documentSchema.safeParse(JSON.parse(text))
  return parsed.success ? parsed.data.workers : []
}

/** The project's rows, newest first. */
export async function readResearchWorkerLedger(project: string): Promise<ResearchWorkerRow[]> {
  const rows = await readRows(researchWorkerLedgerPath(project)).catch(() => [])
  noteResearchWorkerRows(rows)
  return rows.toSorted((a, b) => b.startedAt.localeCompare(a.startedAt))
}

/** Read-modify-write one project's ledger, one at a time in this process. */
export function updateResearchWorkerLedger(
  project: string,
  change: (rows: ResearchWorkerRow[]) => ResearchWorkerRow[],
  now: () => number = Date.now
): Promise<ResearchWorkerRow[]> {
  const file = researchWorkerLedgerPath(project)
  const work = (queues.get(file) ?? Promise.resolve()).then(async () => {
    const cutoff = now() - KEEP_ENDED_MS
    const next = change(await readRows(file).catch(() => []))
      .filter((row) => row.endedAt === null || Date.parse(row.endedAt) > cutoff)
      .slice(-MAX_ROWS)
    noteResearchWorkerRows(next)
    await mkdir(path.dirname(file), { recursive: true })
    const temp = `${file}.${String(process.pid)}.tmp`
    await writeFile(temp, `${JSON.stringify({ schemaVersion: 1, workers: next }, null, 2)}\n`, {
      mode: 0o600
    })
    await rename(temp, file)
    return next
  })
  queues.set(
    file,
    work.catch(() => undefined)
  )
  return work
}

/** The row as `researchWorkers.list` shows it: no internal fields. */
export function workerEntryOf(row: ResearchWorkerRow): ResearchWorkerEntry {
  const { subject: _subject, served: _served, ...entry } = row
  return entry
}
