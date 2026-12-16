import { z } from 'zod'
import {
  MEMORY_DECISION_REASONS,
  researchMemoryListSchema,
  researchMemoryRecordResultSchema,
  type ResearchMemoryList,
  type ResearchMemoryRecordResult
} from '../../shared/research/research-memory'
import { authorizedProjectPath, callHarness, handle } from './research-harness-ipc'

const STORE = 'research-memory-store.mjs'
const MEMORY_ID = /^mem-[1-9]\d{0,8}$/u

const workspaceSchema = z.object({ workspacePath: z.string().min(1).max(4096) }).strict()
const listSchema = workspaceSchema
  .extend({ view: z.enum(['current', 'pending', 'approved', 'history', 'all']).optional() })
  .strict()
const idSchema = workspaceSchema.extend({ id: z.string().regex(MEMORY_ID) })
const decideSchema = idSchema
  .extend({
    decision: z.enum(['approved', 'rejected', 'deferred']),
    reason: z.enum(MEMORY_DECISION_REASONS).nullable(),
    note: z.string().trim().max(400).nullable()
  })
  .strict()
const editSchema = idSchema
  .extend({
    summary: z.string().trim().min(1).max(280).optional(),
    pinned: z.boolean().optional(),
    keep: z.boolean().optional()
  })
  .strict()

/** Local catalog projects only; a decision from the app is always the person's. */
export function registerResearchMemoryIpcHandlers(): void {
  handle('researchMemory:list', listSchema, async (input): Promise<ResearchMemoryList> =>
    researchMemoryListSchema.parse(
      await callHarness(STORE, 'listMemory', await authorizedProjectPath(input.workspacePath), {
        view: input.view ?? 'current'
      })
    )
  )
  handle(
    'researchMemory:decide',
    decideSchema,
    async (input): Promise<ResearchMemoryRecordResult> =>
      researchMemoryRecordResultSchema.parse(
        await callHarness(STORE, 'decideMemory', await authorizedProjectPath(input.workspacePath), {
          id: input.id,
          decision: input.decision,
          reason: input.reason,
          note: input.note || null,
          by: 'user'
        })
      )
  )
  handle('researchMemory:edit', editSchema, async (input): Promise<ResearchMemoryRecordResult> =>
    researchMemoryRecordResultSchema.parse(
      await callHarness(STORE, 'editMemory', await authorizedProjectPath(input.workspacePath), {
        id: input.id,
        summary: input.summary,
        pinned: input.pinned,
        keep: input.keep
      })
    )
  )
  handle(
    'researchMemory:retire',
    idSchema.strict(),
    async (input): Promise<ResearchMemoryRecordResult> =>
      researchMemoryRecordResultSchema.parse(
        await callHarness(STORE, 'retireMemory', await authorizedProjectPath(input.workspacePath), {
          id: input.id,
          reason: 'operator_request'
        })
      )
  )
  handle(
    'researchMemory:restore',
    idSchema.strict(),
    async (input): Promise<ResearchMemoryRecordResult> =>
      researchMemoryRecordResultSchema.parse(
        await callHarness(
          STORE,
          'restoreMemory',
          await authorizedProjectPath(input.workspacePath),
          {
            id: input.id
          }
        )
      )
  )
}
