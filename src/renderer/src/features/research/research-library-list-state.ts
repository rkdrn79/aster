import { create } from 'zustand'
import type { PaperReadingStatus } from '../../../../shared/research/research-library'

export type LibraryStatusFilter = 'all' | PaperReadingStatus

const FILTER_STORAGE_KEY = 'aster.research.library.filter.v1'

function readStoredFilter(): LibraryStatusFilter {
  try {
    const value = window.localStorage.getItem(FILTER_STORAGE_KEY)
    return value === 'unread' || value === 'reading' || value === 'read' ? value : 'all'
  } catch {
    return 'all'
  }
}

type LibraryListState = {
  query: string
  filter: LibraryStatusFilter
  setQuery: (query: string) => void
  setFilter: (filter: LibraryStatusFilter) => void
}

/**
 * The Library list's search and status filter. They live outside the list because a hub panel
 * unmounts the list when a paper opens, and coming back must not lose what was being looked for.
 * The filter is also kept across launches; the search words are not.
 */
export const useLibraryListState = create<LibraryListState>((set) => ({
  query: '',
  filter: readStoredFilter(),
  setQuery: (query) => set({ query }),
  setFilter: (filter) => {
    try {
      window.localStorage.setItem(FILTER_STORAGE_KEY, filter)
    } catch {
      // The filter still applies for this session.
    }
    set({ filter })
  }
}))
