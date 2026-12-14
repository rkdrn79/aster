import type {
  ResearchMemoryList,
  ResearchMemoryReason,
  ResearchMemoryRecord
} from '../../../../shared/research/research-memory'
import { useResearchChatCardStore } from './chat-cards/research-chat-card-store'
import { researchErrorText } from './research-error-text'
import { researchRecords } from './research-host-record-routes'
import type { ResearchRecordsOwner } from './research-host-records'

/**
 * The person's calls on the project's memory, as the harness on the project's host records them;
 * each resolves to an error sentence or null.
 */
async function call(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run()
    // Why: the card and the panel read the same records; each re-reads at once.
    useResearchChatCardStore.getState().refreshSources()
    return null
  } catch (cause) {
    return researchErrorText(cause)
  }
}

export function decideResearchMemory(
  owner: ResearchRecordsOwner,
  record: Pick<ResearchMemoryRecord, 'id'>,
  decision: 'approved' | 'rejected' | 'deferred',
  reason: ResearchMemoryReason | null
): Promise<string | null> {
  return call(() =>
    researchRecords.memory.decide(owner, {
      workspacePath: owner.workspacePath,
      id: record.id,
      decision,
      reason,
      note: null
    })
  )
}

export function editResearchMemory(
  owner: ResearchRecordsOwner,
  id: string,
  change: { summary?: string; pinned?: boolean; keep?: boolean }
): Promise<string | null> {
  return call(() =>
    researchRecords.memory.edit(owner, { workspacePath: owner.workspacePath, id, ...change })
  )
}

export function retireResearchMemory(
  owner: ResearchRecordsOwner,
  id: string
): Promise<string | null> {
  return call(() =>
    researchRecords.memory.retire(owner, { workspacePath: owner.workspacePath, id })
  )
}

export function listResearchMemory(
  owner: ResearchRecordsOwner,
  view: 'current' | 'all' = 'current'
): Promise<ResearchMemoryList> {
  return researchRecords.memory.list(owner, { workspacePath: owner.workspacePath, view })
}
