import { create } from 'zustand'

export const RESEARCH_SIDEBAR_TREE_STORAGE_KEY = 'aster.research-sidebar-tree.v1'
const MAX_SAVED_NODES = 400

/** What the person folded or opened by hand; a node with no entry follows its default. */
export type ResearchSidebarTreeOverrides = Readonly<Record<string, boolean>>

/** Saved flags, malformed entries dropped, so a damaged store only costs the defaults. */
export function parseResearchSidebarTreeOverrides(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }
  const overrides: Record<string, boolean> = {}
  for (const [id, open] of Object.entries(value)) {
    if (typeof open === 'boolean' && id.length > 0 && id.length <= 600) {
      overrides[id] = open
    }
  }
  return overrides
}

function readSaved(): Record<string, boolean> {
  try {
    return parseResearchSidebarTreeOverrides(
      JSON.parse(localStorage.getItem(RESEARCH_SIDEBAR_TREE_STORAGE_KEY) ?? '{}')
    )
  } catch {
    return {}
  }
}

export const useResearchSidebarTreeState = create<{ overrides: ResearchSidebarTreeOverrides }>(
  () => ({
    overrides: readSaved()
  })
)

export function researchSidebarTreeOpen(
  overrides: ResearchSidebarTreeOverrides,
  id: string,
  fallback: boolean
): boolean {
  return overrides[id] ?? fallback
}

/**
 * Remembers one node as open or folded. It lands on what storage holds now, so a project side
 * that saved its own folds since this window loaded does not lose them.
 */
export function setResearchSidebarTreeOpen(id: string, open: boolean): void {
  const saved = readSaved()
  const memory = useResearchSidebarTreeState.getState().overrides
  const merged: Record<string, boolean> = { ...memory, ...saved }
  if (merged[id] === open && memory[id] === open) {
    return
  }
  delete merged[id]
  merged[id] = open
  const ids = Object.keys(merged)
  for (const stale of ids.slice(0, Math.max(0, ids.length - MAX_SAVED_NODES))) {
    delete merged[stale]
  }
  useResearchSidebarTreeState.setState({ overrides: merged })
  try {
    localStorage.setItem(RESEARCH_SIDEBAR_TREE_STORAGE_KEY, JSON.stringify(merged))
  } catch {
    // Why: a full storage only means the tree reopens at its defaults.
  }
}

let followingOtherWindows = false

/** A fold made in another window (a side, a project window) shows here too. */
export function followResearchSidebarTreeFromOtherWindows(): void {
  if (followingOtherWindows || typeof window === 'undefined') {
    return
  }
  followingOtherWindows = true
  window.addEventListener('storage', (event) => {
    if (event.key === RESEARCH_SIDEBAR_TREE_STORAGE_KEY) {
      useResearchSidebarTreeState.setState({ overrides: readSaved() })
    }
  })
}
