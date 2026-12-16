import { beforeEach, expect, it, vi } from 'vitest'
import {
  emptyResearchLibraryDocument,
  type LibraryPaper,
  type PaperHighlight,
  type ResearchLibraryDocument
} from '../../../../shared/research/research-library'

type ToastOptions = { action: { onClick: () => void }; description?: string }
const mocks = vi.hoisted(() => ({
  toast: Object.assign(vi.fn<(title: string, options: ToastOptions) => void>(), {
    error: vi.fn()
  }),
  getState: vi.fn()
}))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('./research-library-store', () => ({ useResearchLibrary: { getState: mocks.getState } }))

import { removePapersWithUndo } from './research-library-remove'

const scope = { hostId: 'local', workspaceId: 'w', workspacePath: '/p' }
const ID_A = '6cdb88a7-3e9a-4f34-b4f7-5278d87d7dbd'
const ID_B = '0b8a4c1e-5a4f-4c71-8b53-7c6f1a2d9e10'
const now = '2026-12-01T00:00:00Z'

function paper(id: string, notes?: string): LibraryPaper {
  return {
    id,
    scope,
    title: `Paper ${id.slice(0, 4)}`,
    tags: [],
    status: 'unread',
    createdAt: now,
    updatedAt: now,
    ...(notes ? { notes } : {})
  }
}

const highlight: PaperHighlight = {
  id: '9d2f1c10-0000-4000-8000-000000000001',
  paperId: ID_A,
  pageNumber: 2,
  text: 'a passage',
  color: 'yellow',
  rects: [],
  createdAt: now
}

let document: ResearchLibraryDocument

beforeEach(() => {
  document = {
    ...emptyResearchLibraryDocument(),
    papers: [paper(ID_A, 'my notes'), paper(ID_B)],
    highlights: [highlight]
  }
  mocks.toast.mockClear()
  mocks.getState.mockReset().mockImplementation(() => ({
    document,
    update: async (change: (current: ResearchLibraryDocument) => ResearchLibraryDocument) => {
      document = change(document)
    }
  }))
})

it('removes a paper with its highlights and brings both back from the toast', async () => {
  expect(await removePapersWithUndo([ID_A])).toBe(true)
  expect(document.papers.map((entry) => entry.id)).toEqual([ID_B])
  expect(document.highlights).toEqual([])
  const [, options] = mocks.toast.mock.calls[0]
  // The paper had notes and a highlight, so the toast says they went too.
  expect(options.description).toContain('highlights')
  options.action.onClick()
  await vi.waitFor(() => expect(document.papers.map((entry) => entry.id)).toEqual([ID_B, ID_A]))
  expect(document.papers.find((entry) => entry.id === ID_A)?.notes).toBe('my notes')
  expect(document.highlights).toEqual([highlight])
})

it('says nothing extra for a bare paper and ignores ids it does not hold', async () => {
  expect(await removePapersWithUndo(['not-here'])).toBe(false)
  expect(mocks.toast).not.toHaveBeenCalled()
  expect(await removePapersWithUndo([ID_B])).toBe(true)
  const [, options] = mocks.toast.mock.calls[0]
  expect(options.description).toBeUndefined()
})
