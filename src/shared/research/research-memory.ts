import { z } from 'zod'
import type { MEMORY_DECISION_REASONS } from '../../research-harness/research-memory-model.mjs'
import {
  MEMORY_RETIRED_REASONS,
  MEMORY_SCOPE_KINDS,
  MEMORY_SOURCE_KINDS,
  MEMORY_STATES,
  MEMORY_TYPES
} from '../../research-harness/research-memory-model.mjs'

export {
  MAX_SUMMARY_CHARS,
  MEMORY_ARCHIVE_AFTER_DAYS,
  MEMORY_DECISION_REASONS,
  MEMORY_STALE_AFTER_DAYS,
  MEMORY_TYPES
} from '../../research-harness/research-memory-model.mjs'

// Why catch: these mirror the harness's record files; a newer harness must not break the UI.
const nullableText = z.string().nullable().catch(null)

export type ResearchMemoryType = (typeof MEMORY_TYPES)[number]
export type ResearchMemoryReason = (typeof MEMORY_DECISION_REASONS)[number]

/** One stored memory record (`aster_memory_record/v1`), with the lifecycle the reader computed. */
export const researchMemoryRecordSchema = z.object({
  id: z.string(),
  revision: z.number().int().catch(1),
  type: z.enum(MEMORY_TYPES),
  summary: z.string(),
  tags: z.array(z.string()).catch([]),
  scope: z.object({ kind: z.enum(MEMORY_SCOPE_KINDS), ref: nullableText }),
  source: z.object({ kind: z.enum(MEMORY_SOURCE_KINDS), ref: nullableText }),
  retention: z.enum(['short', 'durable']).catch('short'),
  state: z.enum(MEMORY_STATES),
  pinned: z.boolean().catch(false),
  replaces: nullableText,
  supersededBy: nullableText,
  flags: z.array(z.string()).catch([]),
  createdAt: z.string(),
  updatedAt: z.string(),
  refreshedAt: nullableText,
  decision: z
    .object({
      by: z.string(),
      decision: z.string(),
      reason: nullableText,
      note: nullableText,
      at: z.string(),
      userWords: nullableText.optional()
    })
    .nullable()
    .catch(null),
  retired: z
    .object({
      reason: z.enum(MEMORY_RETIRED_REASONS).catch('retired'),
      code: nullableText.optional(),
      at: z.string(),
      by: z.string().catch('auto')
    })
    .nullable()
    .catch(null),
  lifecycle: z.enum(['fresh', 'stale', 'archived']).optional().catch('fresh')
})
export type ResearchMemoryRecord = z.infer<typeof researchMemoryRecordSchema>

export const researchMemoryListSchema = z.object({
  view: z.string(),
  records: z.array(researchMemoryRecordSchema),
  counts: z.object({
    pending: z.number(),
    deferred: z.number(),
    approved: z.number(),
    history: z.number()
  })
})
export type ResearchMemoryList = z.infer<typeof researchMemoryListSchema>

export const researchMemoryRecordResultSchema = z.object({ record: researchMemoryRecordSchema })
export type ResearchMemoryRecordResult = z.infer<typeof researchMemoryRecordResultSchema>

export type ResearchMemoryView = 'current' | 'pending' | 'approved' | 'history' | 'all'
