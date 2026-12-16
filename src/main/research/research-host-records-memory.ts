import { listMemory } from '../../research-harness/research-memory-read.mjs'
import {
  decideMemory,
  editMemory,
  restoreMemory,
  retireMemory
} from '../../research-harness/research-memory-store.mjs'
import {
  researchMemoryListSchema,
  researchMemoryRecordResultSchema,
  type ResearchMemoryList,
  type ResearchMemoryReason,
  type ResearchMemoryRecordResult,
  type ResearchMemoryView
} from '../../shared/research/research-memory'
import type { ResearchProjectRoot } from './research-project-files'

// The project's reviewed memory on the host that owns the workspace, in the shapes the desktop's
// `researchMemory:*` IPC returns. Every change here is the person's (`by: 'user'`).

export async function listResearchHostMemory(
  root: ResearchProjectRoot,
  view: ResearchMemoryView | undefined
): Promise<ResearchMemoryList> {
  return researchMemoryListSchema.parse(await listMemory(root.path, { view: view ?? 'current' }))
}

export async function decideResearchHostMemory(
  root: ResearchProjectRoot,
  input: {
    id: string
    decision: 'approved' | 'rejected' | 'deferred'
    reason: ResearchMemoryReason | null
    note: string | null
  }
): Promise<ResearchMemoryRecordResult> {
  return researchMemoryRecordResultSchema.parse(
    await decideMemory(root.path, {
      id: input.id,
      decision: input.decision,
      reason: input.reason,
      note: input.note || null,
      by: 'user'
    })
  )
}

export async function editResearchHostMemory(
  root: ResearchProjectRoot,
  input: { id: string; summary?: string; pinned?: boolean; keep?: boolean }
): Promise<ResearchMemoryRecordResult> {
  return researchMemoryRecordResultSchema.parse(
    await editMemory(root.path, {
      id: input.id,
      summary: input.summary,
      pinned: input.pinned,
      keep: input.keep
    })
  )
}

export async function retireResearchHostMemory(
  root: ResearchProjectRoot,
  id: string
): Promise<ResearchMemoryRecordResult> {
  return researchMemoryRecordResultSchema.parse(
    await retireMemory(root.path, { id, reason: 'operator_request' })
  )
}

export async function restoreResearchHostMemory(
  root: ResearchProjectRoot,
  id: string
): Promise<ResearchMemoryRecordResult> {
  return researchMemoryRecordResultSchema.parse(await restoreMemory(root.path, { id }))
}
