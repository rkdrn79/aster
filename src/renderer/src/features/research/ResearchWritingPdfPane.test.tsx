// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ExperimentRecord } from '../../../../shared/research/research-records'

type ViewerProps = {
  onPageDoubleClick?: (point: { pageNumber: number; x: number; y: number }) => void
}
const mocks = vi.hoisted(() => {
  const outage: { current: { kind: 'offline'; label: string } | null } = { current: null }
  const viewer: { current: ViewerProps } = { current: {} }
  return { openManuscriptPdf: vi.fn(), release: vi.fn(), toast: vi.fn(), outage, viewer }
})

vi.mock('@/store', () => ({
  useAppStore: (select: (state: { openFiles: [] }) => unknown) => select({ openFiles: [] })
}))
vi.mock('./research-pdf-file', () => ({ openManuscriptPdf: mocks.openManuscriptPdf }))
vi.mock('./research-writing-source', () => ({
  resolveManuscriptFile: (owner: { workspacePath: string }, path: string) => ({
    absolutePath: `${owner.workspacePath}/${path}`,
    relativePath: path
  })
}))
vi.mock('./research-writing-compile', () => ({
  useWritingCompile: () => ({
    compiling: false,
    startedAt: null,
    log: '',
    error: null,
    canCancel: false,
    compile: vi.fn(),
    cancel: vi.fn()
  })
}))
vi.mock('./ResearchWritingCompileLog', () => ({
  ResearchWritingCompileLogDialog: () => null,
  ResearchWritingCompileStatus: () => null
}))
vi.mock('@/components/editor/PdfViewer', () => ({
  default: (props: ViewerProps) => {
    mocks.viewer.current = props
    return <div>PDF page</div>
  }
}))
vi.mock('./use-research-host-outage', () => ({ useResearchHostOutage: () => mocks.outage.current }))
vi.mock('sonner', () => ({ toast: { message: mocks.toast } }))

import { ResearchWritingPdfPane } from './ResearchWritingPdfPane'

const record: ExperimentRecord = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Paper',
  projectId: null,
  workspaceId: 'workspace',
  workspacePath: '/research/project',
  hostId: 'runtime:research',
  archived: false,
  createdAt: '2026-10-23T00:00:00Z',
  updatedAt: '2026-10-23T00:00:00Z',
  manuscript: { sourcePath: 'main.tex', pdfPath: 'main.pdf' }
}

afterEach(() => {
  cleanup()
  mocks.openManuscriptPdf.mockReset()
  mocks.release.mockReset()
  mocks.toast.mockReset()
  mocks.outage.current = null
  Reflect.deleteProperty(window, 'api')
})

function pdfSource(key: string) {
  const bytes = new TextEncoder().encode('%PDF-')
  return {
    key,
    size: 5,
    mtime: 1,
    bytes,
    ranged: null,
    whole: async () => bytes,
    release: mocks.release
  }
}

it('keeps rendered PDF pages when unrelated experiment fields change', async () => {
  mocks.openManuscriptPdf.mockImplementation(
    async (_owner: unknown, file: { relativePath: string }) => pdfSource(file.relativePath)
  )
  const rootFile = { absolutePath: '/research/project/main.tex', relativePath: 'main.tex' }
  const view = render(
    <ResearchWritingPdfPane experiment={record} rootFile={rootFile} visible={true} />
  )
  await waitFor(() => expect(mocks.openManuscriptPdf).toHaveBeenCalledTimes(1))
  const renderedPage = await screen.findByText('PDF page')

  view.rerender(
    <ResearchWritingPdfPane
      experiment={{ ...record, updatedAt: '2026-10-24T00:00:00Z' }}
      rootFile={rootFile}
      visible={true}
    />
  )
  expect(mocks.openManuscriptPdf).toHaveBeenCalledTimes(1)
  expect(screen.getByText('PDF page')).toBe(renderedPage)

  view.rerender(
    <ResearchWritingPdfPane
      experiment={{ ...record, manuscript: { sourcePath: 'main.tex', pdfPath: 'revised.pdf' } }}
      rootFile={rootFile}
      visible={true}
    />
  )
  await waitFor(() => expect(mocks.openManuscriptPdf).toHaveBeenCalledTimes(2))
  // Why: the replaced PDF's download pauses once nothing shows it.
  expect(mocks.release).toHaveBeenCalledTimes(1)
  view.unmount()
  expect(mocks.release).toHaveBeenCalledTimes(2)
})

it('jumps from a server project’s PDF to its TeX, and says quietly when the server is out', async () => {
  const sourceAt = vi.fn(async () => ({ status: 'ok', sourcePath: 'sections/intro.tex', line: 12 }))
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: { researchSynctex: { sourceAt, sourceRanges: vi.fn(), pdfAt: vi.fn() } }
  })
  mocks.openManuscriptPdf.mockImplementation(async () => pdfSource('main.pdf'))
  const rootFile = { absolutePath: '/research/project/main.tex', relativePath: 'main.tex' }
  const onSourceJump = vi.fn()
  const pane = () => (
    <ResearchWritingPdfPane
      experiment={record}
      rootFile={rootFile}
      visible={true}
      onSourceJump={onSourceJump}
    />
  )
  const view = render(pane())
  await screen.findByText('PDF page')
  mocks.viewer.current.onPageDoubleClick?.({ pageNumber: 1, x: 10, y: 20 })
  await waitFor(() => expect(onSourceJump).toHaveBeenCalledWith('sections/intro.tex', 12))
  expect(sourceAt).toHaveBeenCalledWith({
    workspace: {
      hostId: 'runtime:research',
      workspaceId: 'workspace',
      workspacePath: '/research/project'
    },
    pdfPath: 'main.pdf',
    mainSourcePath: 'main.tex',
    pageNumber: 1,
    x: 10,
    y: 20
  })

  mocks.outage.current = { kind: 'offline', label: 'gpu-box' }
  view.rerender(pane())
  mocks.viewer.current.onPageDoubleClick?.({ pageNumber: 1, x: 10, y: 20 })
  await waitFor(() =>
    expect(mocks.toast).toHaveBeenCalledWith('Server not connected. Try again when it is back.')
  )
  expect(sourceAt).toHaveBeenCalledTimes(1)
})
