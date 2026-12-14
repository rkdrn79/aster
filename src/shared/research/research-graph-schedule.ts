import { z } from 'zod'
import { researchWatchOwnerSchema } from './research-run-watch'

// The host's list of research graphs it schedules (`<userData>/research/graph-schedules.json`).
// The graph itself stays in the project (`<record root>/graphs/<id>.json`); this list only says
// which graphs this host advances, whom it wakes, and the wake-ups not yet delivered.

const isoTime = z.iso.datetime({ offset: true })

export const RESEARCH_GRAPH_EVENT_KINDS = [
  'node_done',
  'node_failed',
  'node_stuck',
  'person_waiting',
  'graph_done',
  'graph_stopped',
  'graph_cancelled'
] as const
export type ResearchGraphEventKind = (typeof RESEARCH_GRAPH_EVENT_KINDS)[number]

export const researchGraphEventSchema = z.object({
  /** Stable per graph, node, attempt and kind, so a re-read never queues an event twice. */
  id: z.string().min(1).max(200),
  at: isoTime,
  kind: z.enum(RESEARCH_GRAPH_EVENT_KINDS),
  node: z.string().max(64).nullable(),
  text: z.string().max(600),
  /** Wakes the chat at the end of this pass; other events wait for the batch window. */
  attention: z.boolean()
})
export type ResearchGraphEvent = z.infer<typeof researchGraphEventSchema>

export const researchGraphScheduleSchema = z.object({
  project: z.string().min(1).max(4096),
  graphId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/),
  owner: researchWatchOwnerSchema.nullable(),
  state: z.enum(['active', 'ended']),
  addedAt: isoTime,
  endedAt: isoTime.nullable(),
  lastPassAt: isoTime.nullable(),
  lastError: z.string().max(400).nullable(),
  /** Each node's state as the last pass saw it; transitions since become events. */
  seen: z.record(z.string(), z.string().max(32)),
  /** The graph's state as the last pass saw it. */
  seenGraph: z.string().max(32).nullable(),
  pending: z.array(researchGraphEventSchema).max(200),
  delivery: z
    .object({
      attempts: z.number().int().nonnegative(),
      lastAttemptAt: isoTime.nullable(),
      detail: z.string().max(400).nullable(),
      /** When the first undelivered event of this batch was queued; the operation id's stamp. */
      stampMs: z.number().int().nonnegative().nullable()
    })
    .nullable(),
  /** Delivered wake-ups in the last hour, for the per-hour limit. */
  wakes: z.array(isoTime).max(50)
})
export type ResearchGraphSchedule = z.infer<typeof researchGraphScheduleSchema>

export const researchGraphScheduleDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().nonnegative().optional(),
  schedules: z.array(researchGraphScheduleSchema).max(500)
})
export type ResearchGraphScheduleDocument = z.infer<typeof researchGraphScheduleDocumentSchema>

export function emptyResearchGraphScheduleDocument(): ResearchGraphScheduleDocument {
  return { schemaVersion: 1, revision: 0, schedules: [] }
}

export function newResearchGraphSchedule(input: {
  project: string
  graphId: string
  owner: ResearchGraphSchedule['owner']
  now: Date
}): ResearchGraphSchedule {
  return {
    project: input.project,
    graphId: input.graphId,
    owner: input.owner,
    state: 'active',
    addedAt: input.now.toISOString(),
    endedAt: null,
    lastPassAt: null,
    lastError: null,
    seen: {},
    seenGraph: null,
    pending: [],
    delivery: null,
    wakes: []
  }
}
