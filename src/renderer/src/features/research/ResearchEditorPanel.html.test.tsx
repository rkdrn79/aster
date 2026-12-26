// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HtmlDocPreviewProps } from '@/components/browser-pane/workspace-doc/html-doc-preview-props'
import type { OpenFile } from '@/store/slices/editor/types/open-file'

type Outage = { kind: 'offline'; label: string } | null

const mocks = vi.hoisted(() => {
  const previews: HtmlDocPreviewProps[] = []
  const released: string[] = []
  const host: { outage: Outage; environmentId: string | null } = {
    outage: null,
    environmentId: null
  }
  return { previews, released, host, reload: vi.fn(), openExternally: vi.fn() }
})

vi.mock('@/store', async () => {
  const { create } = await import('zustand')
  const files: OpenFile[] = []
  const useAppStore = create(() => ({
    activeWorktreeId: 'wt-1',
    openFiles: files,
    unifiedTabsByWorktree: {},
    getKnownWorktreeById: () => ({ path: '/repo' })
  }))
  return { useAppStore }
})
vi.mock('@/components/editor/EditorPanel', () => ({
  default: ({ activeFileId }: { activeFileId: string }) => (
    <div data-testid="editor">editor:{activeFileId}</div>
  )
}))
vi.mock('@/components/browser-pane/workspace-doc/HtmlDocPreview', () => ({
  HtmlDocPreview: (props: HtmlDocPreviewProps) => {
    mocks.previews.push(props)
    return (
      <div data-testid="preview">
        {props.renderChrome?.({
          identity: {
            absolutePath: props.filePath,
            directoryPrefix: '',
            fileName: '',
            hostLabel: null
          },
          ready: true,
          reload: mocks.reload,
          hardReload: vi.fn(),
          openExternally: mocks.openExternally
        })}
      </div>
    )
  }
}))
vi.mock('@/lib/doc-preview-grants', () => ({
  buildDocPreviewGrantRequest: () => ({ owner: { kind: 'local' } }),
  releaseDocPreviewGrant: (id: string) => mocks.released.push(id)
}))
vi.mock('@/lib/worktree-runtime-owner', () => ({
  runtimeEnvironmentIdOrLocalUnlessTwin: () => mocks.host.environmentId
}))
vi.mock('./use-research-host-outage', () => ({ useResearchHostOutage: () => mocks.host.outage }))

import { useAppStore } from '@/store'
import { ResearchEditorPanel } from './ResearchEditorPanel'
import {
  ResearchPanelHostContext,
  useResearchPanelChrome,
  type ResearchPanelHost
} from './research-panel-host'
import { resetResearchHtmlViews } from './research-html-view'

function openFile(filePath: string, mode: 'edit' | 'diff' = 'edit'): OpenFile {
  const file: OpenFile = {
    id: `file:${filePath}`,
    filePath,
    relativePath: filePath.replace('/repo/', ''),
    worktreeId: 'wt-1',
    language: 'html',
    mode,
    isDirty: false
  }
  useAppStore.setState({ openFiles: [file] })
  return file
}

const hosts = new Map<string, ResearchPanelHost>()

function hostFor(target: string): ResearchPanelHost {
  const host = hosts.get(target) ?? {
    panelId: 'p1',
    kind: 'editor',
    target,
    revision: 0,
    visible: true,
    toolbar: null
  }
  hosts.set(target, host)
  return host
}

function mount(target: string) {
  const host = hostFor(target)
  return render(
    <ResearchPanelHostContext.Provider value={host}>
      <ResearchEditorPanel />
    </ResearchPanelHostContext.Provider>
  )
}

function menu(): string[] {
  return (useResearchPanelChrome.getState().menus.p1?.() ?? []).map((item) => item.label)
}

function choose(label: string): void {
  const item = useResearchPanelChrome
    .getState()
    .menus.p1?.()
    .find((entry) => entry.label === label)
  act(() => item?.onSelect())
}

beforeEach(() => {
  mocks.previews.length = 0
  mocks.released.length = 0
  mocks.host.outage = null
  mocks.host.environmentId = null
  vi.clearAllMocks()
  resetResearchHtmlViews()
})
afterEach(cleanup)

describe('an HTML file in an Editor panel', () => {
  it('renders the page through the document preview, with no toolbar row of its own', () => {
    const file = openFile('/repo/reports/index.html')
    mount(file.id)

    expect(screen.getByTestId('preview')).toBeInTheDocument()
    expect(screen.queryByTestId('editor')).toBeNull()
    const props = mocks.previews.at(-1)
    expect(props).toMatchObject({
      filePath: '/repo/reports/index.html',
      worktreeId: 'wt-1',
      allowLocal: true,
      holdsGuestFocus: false,
      isActive: true
    })
    expect(props?.previewId).toMatch(/^research-html-/)
    expect(props?.renderChrome).toBeTypeOf('function')
    expect(menu()).toEqual(['View source', 'Open in browser', 'Reload', 'Copy path'])
  })

  it('View source turns the same panel into the editor, and Preview back', () => {
    const file = openFile('/repo/reports/index.html')
    mount(file.id)

    choose('View source')
    expect(screen.getByTestId('editor')).toHaveTextContent(file.id)
    expect(menu()).toEqual(['Preview', 'Open in browser', 'Copy path'])

    choose('Preview')
    expect(screen.getByTestId('preview')).toBeInTheDocument()
  })

  it('remembers View source for the file when it is opened again', async () => {
    const file = openFile('/repo/reports/index.html')
    const first = mount(file.id)
    const previewId = mocks.previews.at(-1)?.previewId
    choose('View source')
    first.unmount()
    // The grant goes back once the page is off screen, a tick later (StrictMode remounts at once).
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(mocks.released).toContain(previewId)

    mount(file.id)

    expect(screen.getByTestId('editor')).toBeInTheDocument()
  })

  it('reloads and opens in the browser through the preview it shows', () => {
    const file = openFile('/repo/reports/index.html')
    mount(file.id)

    choose('Reload')
    choose('Open in browser')

    expect(mocks.reload).toHaveBeenCalledOnce()
    expect(mocks.openExternally).toHaveBeenCalledOnce()
  })

  it("reads a paired server's report and its assets from that server", () => {
    mocks.host.environmentId = 'env-vip'
    const file = openFile('/repo/reports/index.html')
    mount(file.id)

    expect(mocks.previews.at(-1)).toMatchObject({
      runtimeEnvironmentId: 'env-vip',
      filePath: '/repo/reports/index.html'
    })
  })

  it('says quietly that the server is not connected, and drops the old grant', () => {
    mocks.host.outage = { kind: 'offline', label: 'VEGA' }
    const file = openFile('/repo/reports/index.html')
    mount(file.id)

    expect(screen.getByRole('status')).toHaveTextContent('The server is not connected')
    expect(screen.queryByTestId('preview')).toBeNull()
    expect(mocks.released.some((id) => id.startsWith('research-html-'))).toBe(true)
    expect(menu()).toEqual(['View source', 'Open in browser', 'Copy path'])
  })

  it('keeps markdown and diffs in the editor, with no HTML menu', () => {
    const notes = openFile('/repo/notes.md')
    const first = mount(notes.id)
    expect(screen.getByTestId('editor')).toBeInTheDocument()
    expect(useResearchPanelChrome.getState().menus.p1).toBeUndefined()
    first.unmount()

    const diff = openFile('/repo/reports/index.html', 'diff')
    mount(diff.id)
    expect(screen.getByTestId('editor')).toBeInTheDocument()
  })
})
