// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement, Fragment } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { LibraryPaper } from '../../../../shared/research/research-library'

const mocks = vi.hoisted(() => ({
  copy: vi.fn(async () => true),
  download: vi.fn(async () => undefined),
  open: vi.fn(async () => undefined),
  reveal: vi.fn(async () => undefined),
  remove: vi.fn(async () => true)
}))
vi.mock('./research-save-to-computer', () => ({ copyTextWithToast: mocks.copy }))
vi.mock('./research-library-pdf-actions', () => ({
  downloadLibraryPdf: mocks.download,
  openLibraryPdfExternally: mocks.open,
  revealLibraryPdf: mocks.reveal,
  libraryPdfIsOnThisMac: (paper: Pick<LibraryPaper, 'scope'>) => paper.scope.hostId === 'local'
}))
vi.mock('./research-library-remove', () => ({ removePapersWithUndo: mocks.remove }))
vi.mock('./research-library-bibliography-add', () => ({ addPaperToBibliography: vi.fn() }))
vi.mock('./research-library-paper-records', () => ({ updateLibraryPaper: vi.fn() }))
vi.mock('@/lib/reveal-in-file-manager', () => ({
  getRevealInFileManagerLabel: () => 'Reveal in Finder'
}))

import { PaperMenuItems, type PaperMenuParts } from './research-library-paper-menu'

const Pass = ({ children }: { children?: React.ReactNode }): React.JSX.Element =>
  createElement(Fragment, null, children)
const parts: PaperMenuParts = {
  Item: ({ children, disabled, onSelect }) =>
    createElement(
      'button',
      { role: 'menuitem', disabled, onClick: () => onSelect?.(new Event('select')) },
      children
    ),
  Separator: () => null,
  Shortcut: Pass,
  Sub: Pass,
  SubTrigger: Pass,
  SubContent: Pass
}

function paper(extra: Partial<LibraryPaper> = {}): LibraryPaper {
  return {
    id: '6cdb88a7-3e9a-4f34-b4f7-5278d87d7dbd',
    scope: { hostId: 'local', workspaceId: 'w', workspacePath: '/p' },
    title: 'Denoising Diffusion Probabilistic Models',
    authors: 'Jonathan Ho, Ajay Jain',
    year: 2020,
    bibtexKey: 'ho2020ddpm',
    pdfPath: '.aster/library/papers/ho2020ddpm.pdf',
    externalUrl: 'https://arxiv.org/abs/2006.11239',
    tags: [],
    status: 'unread',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...extra
  }
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockClear()
  }
})
afterEach(cleanup)

it('copies BibTeX and the \\cite command under the key the paper is cited by', () => {
  render(<PaperMenuItems parts={parts} paper={paper()} />)
  fireEvent.click(screen.getByRole('menuitem', { name: 'Copy BibTeX' }))
  expect(mocks.copy).toHaveBeenCalledWith(expect.stringContaining('@misc{ho2020ddpm,'), 'BibTeX')
  fireEvent.click(screen.getByRole('menuitem', { name: 'Copy \\cite{ho2020ddpm}' }))
  expect(mocks.copy).toHaveBeenLastCalledWith('\\cite{ho2020ddpm}', '\\cite{ho2020ddpm}')
})

it('offers the PDF on this Mac in the default app, in Finder and as a download', () => {
  render(<PaperMenuItems parts={parts} paper={paper()} />)
  fireEvent.click(screen.getByRole('menuitem', { name: 'Open PDF in default app' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Reveal in Finder' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Download PDF…' }))
  expect(mocks.open).toHaveBeenCalledOnce()
  expect(mocks.reveal).toHaveBeenCalledOnce()
  expect(mocks.download).toHaveBeenCalledOnce()
})

it('has no Finder item for a server paper, and disables the PDF while the server is away', () => {
  const remote = paper({
    scope: { hostId: 'runtime:abc', workspaceId: 'w', workspacePath: '/srv/p' }
  })
  render(<PaperMenuItems parts={parts} paper={remote} serverReachable={false} />)
  expect(screen.queryByRole('menuitem', { name: 'Reveal in Finder' })).toBeNull()
  expect(screen.getByRole('menuitem', { name: 'Download PDF…' })).toBeDisabled()
  expect(screen.getByRole('menuitem', { name: 'Open PDF in default app' })).toBeDisabled()
})

it('leaves out the PDF items for a paper without one, and removes with Undo from the menu', () => {
  render(<PaperMenuItems parts={parts} paper={paper({ pdfPath: undefined })} />)
  expect(screen.queryByRole('menuitem', { name: 'Download PDF…' })).toBeNull()
  fireEvent.click(screen.getByRole('menuitem', { name: /Remove from library/ }))
  expect(mocks.remove).toHaveBeenCalledWith(['6cdb88a7-3e9a-4f34-b4f7-5278d87d7dbd'])
})
