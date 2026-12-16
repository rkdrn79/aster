import { useEffect, useRef, useState } from 'react'
import { translate } from '@/i18n/i18n'
import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import type { ResearchRunSort } from './research-run-list-sort'
import { RUN_STATUS_FILTERS } from './research-run-list-text'
import { researchRunId } from './research-run-actions'
import { copyTextWithToast } from './research-save-to-computer'

export const RUN_SORTS: readonly ResearchRunSort[] = ['newest', 'name', 'status', 'metric']

export function runSortOf(value: string): ResearchRunSort {
  return RUN_SORTS.find((sort) => sort === value) ?? 'newest'
}

/** Rows drawn at first; a long Experiment adds more on request instead of mounting hundreds. */
export const RUN_PAGE_SIZE = 100
const VIEW_STORAGE_KEY = 'aster.research.runList.view.v1'

type RunListView = { status: string; sort: ResearchRunSort }

/** The status filter and the order stay as the person left them, across Experiments and launches. */
function readStoredView(): RunListView {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(VIEW_STORAGE_KEY) ?? 'null')
    if (saved && typeof saved === 'object') {
      const status = Object.getOwnPropertyDescriptor(saved, 'status')?.value
      const sort = Object.getOwnPropertyDescriptor(saved, 'sort')?.value
      return {
        status:
          typeof status === 'string' && RUN_STATUS_FILTERS.some((value) => value === status)
            ? status
            : 'all',
        sort: runSortOf(typeof sort === 'string' ? sort : 'newest')
      }
    }
  } catch {
    // No saved view, or storage is unavailable: start from the default.
  }
  return { status: 'all', sort: 'newest' }
}

/** The list's status filter, order and how many pages of rows are drawn; the first two persist. */
export function useRunListView(search: string) {
  const [initial] = useState(readStoredView)
  const [status, setStatus] = useState(initial.status)
  const [sort, setSort] = useState<ResearchRunSort>(initial.sort)
  // Why keyed: a new search or filter starts from the top again, without an effect that resets.
  const filterKey = `${search}\u0000${status}\u0000${sort}`
  const [paged, setPaged] = useState({ key: filterKey, pages: 1 })
  const pages = paged.key === filterKey ? paged.pages : 1
  const list = useRef<HTMLUListElement | null>(null)
  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify({ status, sort }))
    } catch {
      // Storage is full or off: the view just is not remembered.
    }
  }, [status, sort])
  return {
    status,
    setStatus,
    sort,
    setSort,
    pages,
    showMore: () => setPaged({ key: filterKey, pages: pages + 1 }),
    list
  }
}

/**
 * Arrows walk the list without selecting (selecting reads the Run's files), Enter opens, and
 * Cmd/Ctrl+C on a row copies the Run's id when no text is selected.
 */
export function onRunListKeyDown(
  event: React.KeyboardEvent<HTMLUListElement>,
  list: HTMLUListElement | null,
  runs: readonly ResearchRunRecord[]
): void {
  const rowButton =
    event.target instanceof Element ? event.target.closest<HTMLElement>('[data-run-row]') : null
  if (!rowButton) {
    return
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c') {
    const run = runs.find((entry) => entry.id === rowButton.dataset.runRow)
    if (run && !window.getSelection()?.toString()) {
      event.preventDefault()
      void copyTextWithToast(researchRunId(run), translate('research.runActions.whatId', 'Run id'))
    }
    return
  }
  const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
  if (!step) {
    return
  }
  const rows = [...(list?.querySelectorAll<HTMLElement>('[data-run-row]') ?? [])]
  const next = rows[rows.indexOf(rowButton) + step]
  if (next) {
    event.preventDefault()
    next.focus()
  }
}
