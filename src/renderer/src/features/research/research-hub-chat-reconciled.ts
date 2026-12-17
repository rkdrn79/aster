import { create } from 'zustand'
import {
  persistSavedRecord,
  readSavedRecord,
  type SavedRecord
} from './research-hub-chat-tabs-storage'
import { researchHubChatKey, type ResearchHubScope } from './research-hub-scope'

// Which projects were settled with 1.4.2's one set of open chats. In 1.4.1 a closed tab only hid
// its chat, so a project's host may still list chats the strip left out; once settled, the strip
// takes every chat its host lists (see research-hub-chat-reconcile).

export const RESEARCH_HUB_RECONCILED_STORAGE_KEY = 'aster.research-hub-chat-tabs.reconciled.v1'

function parseReconciled(value: unknown): SavedRecord<number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }
  const saved: SavedRecord<number> = {}
  for (const [key, at] of Object.entries(value)) {
    if (typeof at === 'number' && Number.isFinite(at)) {
      saved[key] = at
    }
  }
  return saved
}

/** When each project was settled, in ms. */
export const useResearchHubReconciledStore = create<{ byScope: SavedRecord<number> }>(() => ({
  byScope: readSavedRecord(RESEARCH_HUB_RECONCILED_STORAGE_KEY, parseReconciled)
}))

export function researchHubReconciled(scope: ResearchHubScope): boolean {
  return researchHubChatKey(scope) in useResearchHubReconciledStore.getState().byScope
}

export function useResearchHubReconciled(scope: ResearchHubScope | null): boolean {
  return useResearchHubReconciledStore((state) =>
    scope ? researchHubChatKey(scope) in state.byScope : false
  )
}

export function markResearchHubReconciled(scope: ResearchHubScope, now = Date.now()): void {
  const { byScope } = useResearchHubReconciledStore.getState()
  useResearchHubReconciledStore.setState({
    byScope: persistSavedRecord(
      RESEARCH_HUB_RECONCILED_STORAGE_KEY,
      parseReconciled,
      (left, right) => left === right,
      byScope,
      researchHubChatKey(scope),
      now
    )
  })
}

let followingOtherWindows = false

/** Another window that settled a project tells this one, so neither settles it twice. */
export function followResearchHubReconciledFromOtherWindows(): void {
  if (followingOtherWindows || typeof window === 'undefined') {
    return
  }
  followingOtherWindows = true
  window.addEventListener('storage', (event) => {
    if (event.key === RESEARCH_HUB_RECONCILED_STORAGE_KEY) {
      useResearchHubReconciledStore.setState({
        byScope: readSavedRecord(RESEARCH_HUB_RECONCILED_STORAGE_KEY, parseReconciled)
      })
    }
  })
}
