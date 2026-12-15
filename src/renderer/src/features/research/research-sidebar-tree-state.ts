import { create } from 'zustand'
import {
  DEFAULT_RESEARCH_SIDEBAR_ORDER,
  parseResearchSidebarOrder,
  type ResearchSidebarOrder
} from './research-sidebar-order'

export const RESEARCH_SIDEBAR_TREE_STORAGE_KEY = 'aster.research-sidebar-tree.v2'
/** The first version kept only the folds, as one flat record. It is read once and left alone. */
export const RESEARCH_SIDEBAR_TREE_V1_STORAGE_KEY = 'aster.research-sidebar-tree.v1'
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

type SavedTree = { overrides: Record<string, boolean>; order: ResearchSidebarOrder }
/** What storage holds. A null order means none is saved there, so the one in memory stands. */
type StoredTree = { overrides: Record<string, boolean>; order: ResearchSidebarOrder | null }

/** The v2 record: `{ version: 2, folds, order }`. Anything else reads as nothing saved. */
export function parseResearchSidebarTreeSaved(value: unknown): SavedTree | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  if (Reflect.get(value, 'version') !== 2) {
    return null
  }
  return {
    overrides: parseResearchSidebarTreeOverrides(Reflect.get(value, 'folds')),
    order: parseResearchSidebarOrder(Reflect.get(value, 'order'))
  }
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    const parsed: unknown = raw === null ? null : JSON.parse(raw)
    return parsed
  } catch {
    return null
  }
}

/** What storage holds: v2, else the v1 folds carried over (v1 never had an order). */
function readStored(): StoredTree {
  const current = parseResearchSidebarTreeSaved(readJson(RESEARCH_SIDEBAR_TREE_STORAGE_KEY))
  if (current) {
    return current
  }
  return {
    overrides: parseResearchSidebarTreeOverrides(readJson(RESEARCH_SIDEBAR_TREE_V1_STORAGE_KEY)),
    order: null
  }
}

export const useResearchSidebarTreeState = create<{
  overrides: ResearchSidebarTreeOverrides
  order: ResearchSidebarOrder
}>(() => {
  const stored = readStored()
  return { overrides: stored.overrides, order: stored.order ?? DEFAULT_RESEARCH_SIDEBAR_ORDER }
})

export function researchSidebarTreeOpen(
  overrides: ResearchSidebarTreeOverrides,
  id: string,
  fallback: boolean
): boolean {
  return overrides[id] ?? fallback
}

function write(saved: SavedTree): void {
  useResearchSidebarTreeState.setState(saved)
  try {
    localStorage.setItem(
      RESEARCH_SIDEBAR_TREE_STORAGE_KEY,
      JSON.stringify({ version: 2, folds: saved.overrides, order: saved.order })
    )
  } catch {
    // Why: a full storage only means the tree reopens at its defaults.
  }
}

/**
 * Remembers one node as open or folded. It lands on what storage holds now, so a project side
 * that saved its own folds since this window loaded does not lose them.
 */
export function setResearchSidebarTreeOpen(id: string, open: boolean): void {
  const saved = readStored()
  const { overrides: memory, order: memoryOrder } = useResearchSidebarTreeState.getState()
  const merged: Record<string, boolean> = { ...memory, ...saved.overrides }
  if (merged[id] === open && memory[id] === open) {
    return
  }
  delete merged[id]
  merged[id] = open
  const ids = Object.keys(merged)
  for (const stale of ids.slice(0, Math.max(0, ids.length - MAX_SAVED_NODES))) {
    delete merged[stale]
  }
  write({ overrides: merged, order: saved.order ?? memoryOrder })
}

/**
 * Changes the order the person arranged. `change` sees what storage holds now (another window may
 * have moved something since this one loaded) and returns the new order, or null to leave it.
 * Returns whether anything changed.
 */
export function updateResearchSidebarOrder(
  change: (order: ResearchSidebarOrder) => ResearchSidebarOrder | null
): boolean {
  const saved = readStored()
  const { overrides: memory, order: memoryOrder } = useResearchSidebarTreeState.getState()
  const next = change(saved.order ?? memoryOrder)
  if (!next) {
    return false
  }
  write({ overrides: { ...memory, ...saved.overrides }, order: next })
  return true
}

let followingOtherWindows = false

/** A fold or a move made in another window (a side, a project window) shows here too. */
export function followResearchSidebarTreeFromOtherWindows(): void {
  if (followingOtherWindows || typeof window === 'undefined') {
    return
  }
  followingOtherWindows = true
  window.addEventListener('storage', (event) => {
    if (event.key === RESEARCH_SIDEBAR_TREE_STORAGE_KEY) {
      const stored = readStored()
      useResearchSidebarTreeState.setState({
        overrides: stored.overrides,
        ...(stored.order ? { order: stored.order } : {})
      })
    }
  })
}
