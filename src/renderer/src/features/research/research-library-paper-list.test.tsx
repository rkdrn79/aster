// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { LibraryPaper } from '../../../../shared/research/research-library'

const mocks = vi.hoisted(() => ({ remove: vi.fn(async () => true) }))
vi.mock('./research-library-remove', () => ({ removePapersWithUndo: mocks.remove }))
vi.mock('./research-library-paper-menu', () => ({ PaperMenuItems: () => null }))

import { ResearchLibraryPaperList, filterLibraryPapers } from './research-library-paper-list'
import { useLibraryListState } from './research-library-list-state'

const scope = { hostId: 'local', workspaceId: 'w1', workspacePath: '/p' }

function paper(id: string, title: string, extra: Partial<LibraryPaper> = {}): LibraryPaper {
  return {
    id,
    scope,
    title,
    tags: [],
    status: 'unread',
    createdAt: `2026-12-0${id}T00:00:00Z`,
    updatedAt: `2026-12-0${id}T00:00:00Z`,
    ...extra
  }
}

const papers = [
  paper('1', 'Denoising Diffusion Probabilistic Models', { status: 'reading', year: 2020 }),
  paper('2', 'Attention Is All You Need', { notes: 'transformer' }),
  paper('3', 'Token Merging', { bibtexKey: 'bolya2023tome', status: 'read' })
]

beforeEach(() => {
  localStorage.clear()
  useLibraryListState.setState({ query: '', filter: 'all' })
  mocks.remove.mockClear()
})
afterEach(cleanup)

function renderList(selected: string | null = '1') {
  return render(
    <ResearchLibraryPaperList
      papers={papers}
      highlightCounts={new Map()}
      selectedPaperId={selected}
      onSelect={() => undefined}
      onEdit={() => undefined}
    />
  )
}

it('filters by words (title, notes, BibTeX key) and by reading status', () => {
  expect(filterLibraryPapers(papers, 'transformer', 'all').map((entry) => entry.id)).toEqual(['2'])
  expect(filterLibraryPapers(papers, 'bolya2023', 'all').map((entry) => entry.id)).toEqual(['3'])
  expect(filterLibraryPapers(papers, '', 'read').map((entry) => entry.id)).toEqual(['3'])
  expect(filterLibraryPapers(papers, '', 'all').map((entry) => entry.id)).toEqual(['3', '2', '1'])
})

it('keeps the search and the status filter outside the list, and the filter across launches', () => {
  const view = renderList()
  fireEvent.change(screen.getByRole('textbox', { name: 'Search papers' }), {
    target: { value: 'token' }
  })
  fireEvent.click(screen.getByRole('button', { name: 'Read' }))
  view.unmount()
  // The panel unmounts the list when a paper opens; coming back shows the same search.
  renderList()
  expect(screen.getByRole('textbox', { name: 'Search papers' })).toHaveValue('token')
  expect(screen.getByRole('button', { name: 'Read' }).getAttribute('aria-pressed')).toBe('true')
  expect(localStorage.getItem('aster.research.library.filter.v1')).toBe('read')
})

it('moves between papers with the arrow keys and removes the focused one with Delete', () => {
  renderList()
  const rows = document.querySelectorAll<HTMLElement>('[data-paper-row]')
  expect([...rows].map((row) => row.dataset.paperRow)).toEqual(['3', '2', '1'])
  rows[0].focus()
  fireEvent.keyDown(rows[0], { key: 'ArrowDown' })
  expect(document.activeElement).toBe(rows[1])
  fireEvent.keyDown(rows[1], { key: 'ArrowUp' })
  expect(document.activeElement).toBe(rows[0])
  fireEvent.keyDown(rows[1], { key: 'Delete' })
  expect(mocks.remove).toHaveBeenCalledWith(['2'])
})

it('does not remove a paper when Delete is pressed in the search field', () => {
  renderList()
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Search papers' }), { key: 'Delete' })
  expect(mocks.remove).not.toHaveBeenCalled()
})
