import { z } from 'zod'
import { createResearchJsonDocumentStore } from '../research-json-document-store'

// What the attention service keeps between passes and restarts, in the host's own user data
// (never in a project, so an agent editing project files cannot dismiss or silence an item):
// the person's dismissals, items that live only as signals, and what was already pushed.

const MAX_DISMISSED = 500
const MAX_SIGNALS = 200
const MAX_PUSHED = 1000

const isoTime = z.string().max(64)

const signalEntrySchema = z.object({
  /** The item's key within its workspace: the notice or the job id. */
  key: z.string().min(1).max(200),
  kind: z.enum(['escalation', 'held-job']),
  worktreeId: z.string().min(1).max(600),
  ref: z.record(z.string(), z.unknown()),
  title: z.string().max(400),
  at: isoTime
})
export type ResearchAttentionSignalEntry = z.infer<typeof signalEntrySchema>

export const researchAttentionDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().nonnegative().optional(),
  /** Hidden until the record changes: an item comes back when its hash differs. */
  dismissed: z
    .array(z.object({ id: z.string().max(600), contentHash: z.string().max(64), at: isoTime }))
    .max(MAX_DISMISSED),
  signals: z.array(signalEntrySchema).max(MAX_SIGNALS),
  /** `<item id>\0<content hash>` of every item already pushed, so a restart pushes nothing twice. */
  pushed: z.array(z.object({ key: z.string().max(700), at: isoTime })).max(MAX_PUSHED)
})
export type ResearchAttentionDocument = z.infer<typeof researchAttentionDocumentSchema>

export function emptyResearchAttentionDocument(): ResearchAttentionDocument {
  return { schemaVersion: 1, dismissed: [], signals: [], pushed: [] }
}

/** Newest kept: a list over its cap drops its oldest entries. */
export function boundedResearchAttentionDocument(
  document: ResearchAttentionDocument
): ResearchAttentionDocument {
  return {
    ...document,
    dismissed: document.dismissed.slice(-MAX_DISMISSED),
    signals: document.signals.slice(-MAX_SIGNALS),
    pushed: document.pushed.slice(-MAX_PUSHED)
  }
}

export type ResearchAttentionStateStore = {
  read: () => Promise<ResearchAttentionDocument>
  update: (
    mutate: (current: ResearchAttentionDocument) => ResearchAttentionDocument
  ) => Promise<ResearchAttentionDocument>
}

/** `<userData>/research/attention.json`, owner-only. */
export function createResearchAttentionStateStore(): ResearchAttentionStateStore {
  const store = createResearchJsonDocumentStore({
    fileName: 'attention.json',
    schema: researchAttentionDocumentSchema,
    empty: emptyResearchAttentionDocument,
    label: 'Research attention records'
  })
  return {
    read: store.read,
    update: (mutate) => store.update((current) => boundedResearchAttentionDocument(mutate(current)))
  }
}

/** For tests and hosts without user data: the same contract, in memory. */
export function createMemoryResearchAttentionStateStore(): ResearchAttentionStateStore {
  let document = emptyResearchAttentionDocument()
  return {
    read: async () => document,
    update: async (mutate) => {
      document = researchAttentionDocumentSchema.parse(
        boundedResearchAttentionDocument(mutate(document))
      )
      return document
    }
  }
}
