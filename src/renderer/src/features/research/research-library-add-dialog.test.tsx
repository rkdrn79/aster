// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const papers: unknown[] = []
  return { resolve: vi.fn(), add: vi.fn(), papers }
})
vi.mock('./research-library-add', () => ({
  resolvePaperMention: mocks.resolve,
  addLibraryDrafts: mocks.add
}))
vi.mock('./research-library-store', () => ({
  useResearchLibrary: (select: (state: { document: { papers: unknown[] } }) => unknown) =>
    select({ document: { papers: mocks.papers } })
}))
vi.mock('./research-library-pdf-download', () => ({ canDownloadLibraryPdf: () => true }))

import { ResearchLibraryAddDialog } from './research-library-add-dialog'

const scope = { hostId: 'local', workspaceId: 'w', workspacePath: '/p' }
const draft = {
  title: 'Denoising Diffusion Probabilistic Models',
  authors: 'Jonathan Ho, Ajay Jain, Pieter Abbeel',
  year: 2020,
  doi: '10.1145/3292500.3330701',
  tags: []
}

beforeEach(() => {
  mocks.resolve.mockReset()
  mocks.add.mockReset()
  mocks.papers = []
})
afterEach(cleanup)

function renderDialog(initialReference?: string) {
  const onOpenPaper = vi.fn()
  const onOpenChange = vi.fn()
  render(
    <ResearchLibraryAddDialog
      scope={scope}
      open
      initialReference={initialReference}
      onOpenChange={onOpenChange}
      onOpenPaper={onOpenPaper}
    />
  )
  return { onOpenPaper, onOpenChange }
}

it('looks a pasted DOI up on its own and adds the paper it names', async () => {
  mocks.resolve.mockResolvedValue({ kind: 'paper', draft })
  mocks.add.mockResolvedValue({ papers: [{ id: 'new-paper' }], pdfFailure: null })
  const { onOpenPaper } = renderDialog('10.1145/3292500.3330701')
  expect(await screen.findByText(draft.title)).toBeTruthy()
  expect(mocks.resolve).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'doi', doi: '10.1145/3292500.3330701' })
  )
  fireEvent.click(screen.getByRole('button', { name: 'Add to library' }))
  await waitFor(() => expect(onOpenPaper).toHaveBeenCalledWith('new-paper'))
  expect(mocks.add).toHaveBeenCalledWith(scope, [{ draft }])
})

it('says in plain words what it cannot read, and offers another try on a failed lookup', async () => {
  renderDialog()
  const field = screen.getByRole('textbox', { name: 'DOI, arXiv ID or link' })
  fireEvent.change(field, { target: { value: 'a note about diffusion' } })
  fireEvent.submit(field.closest('form')!)
  expect((await screen.findByRole('alert')).textContent).toContain(
    'not a DOI, arXiv ID or paper link'
  )
  expect(mocks.resolve).not.toHaveBeenCalled()

  mocks.resolve
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ kind: 'paper', draft })
  fireEvent.change(field, { target: { value: '2006.11239' } })
  fireEvent.submit(field.closest('form')!)
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(draft.title)).toBeTruthy()
  expect(mocks.resolve).toHaveBeenCalledTimes(2)
})

it('opens the paper the Library already holds instead of adding it twice', async () => {
  mocks.papers = [{ scope, title: draft.title, doi: draft.doi, id: 'held' }]
  mocks.resolve.mockResolvedValue({ kind: 'paper', draft })
  const { onOpenPaper } = renderDialog('10.1145/3292500.3330701')
  fireEvent.click(await screen.findByRole('button', { name: 'Open saved paper' }))
  expect(onOpenPaper).toHaveBeenCalledWith('held')
  expect(mocks.add).not.toHaveBeenCalled()
})
