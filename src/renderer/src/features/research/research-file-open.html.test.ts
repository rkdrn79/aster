// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as WorkspaceFileOpenModule from '@/lib/workspace-file-open'
import type {
  WorkspaceFileOpenRequest,
  WorkspaceFileOpenResult,
  WorkspaceFileOpenRouter
} from '@/lib/workspace-file-open'
import type { WorkspaceFileBrowserPreviewRouter } from '@/lib/file-browser-preview-router'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import type { GitStatusEntry } from '../../../../shared/git-status-types'

const mocks = vi.hoisted(() => {
  const state: Record<string, unknown> = {}
  const router: { current: WorkspaceFileOpenRouter | null } = { current: null }
  const previewRouter: { current: WorkspaceFileBrowserPreviewRouter | null } = { current: null }
  const linkOpener: { current: ((url: string) => boolean) | null } = { current: null }
  return {
    state,
    router,
    previewRouter,
    linkOpener,
    popOut: false,
    openResearchPanel: vi.fn(),
    openLinkedFileInEditor: vi.fn(),
    openUrl: vi.fn()
  }
})

vi.mock('@/store', () => ({ useAppStore: { getState: () => mocks.state } }))
vi.mock('@/lib/workspace-file-open', async (importOriginal) => ({
  ...(await importOriginal<typeof WorkspaceFileOpenModule>()),
  setWorkspaceFileOpenRouter: (router: WorkspaceFileOpenRouter | null) => {
    mocks.router.current = router
  }
}))
vi.mock('@/lib/file-browser-preview-router', () => ({
  setWorkspaceFileBrowserPreviewRouter: (router: WorkspaceFileBrowserPreviewRouter | null) => {
    mocks.previewRouter.current = router
  }
}))
vi.mock('@/components/browser-pane/workspace-doc/doc-preview-external-link-confirmation', () => ({
  setDocPreviewExternalLinkOpener: (opener: ((url: string) => boolean) | null) => {
    mocks.linkOpener.current = opener
  }
}))
vi.mock('@/lib/editor-file-link-open', () => ({
  openLinkedFileInEditor: mocks.openLinkedFileInEditor
}))
vi.mock('@/lib/web-client-location', () => ({ isWebClientLocation: () => false }))
vi.mock('./research-navigation', () => ({
  isResearchPage: (view: string) => view === 'research-hub',
  openResearchView: vi.fn()
}))
vi.mock('./research-panel-dock-store', () => ({
  activateResearchPanel: vi.fn(),
  currentResearchPanelProjectKey: () => 'project-a',
  openResearchPanel: mocks.openResearchPanel,
  researchPanelDockLayout: () => ({ panels: {}, columns: [], focusedColumnId: null, width: null })
}))
vi.mock('./research-window-surface', () => ({
  researchWindowSurfaceTarget: () => (mocks.popOut ? { workspaceId: 'wt-1' } : null),
  isResearchPopOutWindow: () => mocks.popOut
}))

import { useResearchFileOpenRouting } from './research-file-open'
import { researchHtmlView, resetResearchHtmlViews } from './research-html-view'

const REPORT = { worktreeId: 'wt-1', filePath: '/repo/reports/index.html' }
const change = (overrides: Partial<GitStatusEntry> = {}): GitStatusEntry => ({
  path: 'reports/index.html',
  status: 'untracked',
  area: 'untracked',
  ...overrides
})
const openInTabs = vi.fn<(request: WorkspaceFileOpenRequest) => WorkspaceFileOpenResult>()

function route(request: WorkspaceFileOpenRequest): WorkspaceFileOpenResult | null {
  renderHook(() => useResearchFileOpenRouting(true))
  return mocks.router.current?.(request, openInTabs) ?? null
}

type LinkRequest = Extract<WorkspaceFileOpenRequest, { kind: 'link' }>

function chip(overrides: Partial<LinkRequest> = {}): LinkRequest {
  return {
    kind: 'link',
    intent: 'diff',
    file: { filePath: REPORT.filePath, relativePath: 'reports/index.html', worktreeId: 'wt-1' },
    linkIntent: null,
    position: { line: null, column: null },
    isCurrentRequest: () => true,
    executionHostId: LOCAL_EXECUTION_HOST_ID,
    clientLocal: false,
    ...overrides
  }
}

const openFile = vi.fn((file: { filePath: string }) => `file:${file.filePath}`)

beforeEach(() => {
  vi.clearAllMocks()
  resetResearchHtmlViews()
  mocks.popOut = false
  mocks.router.current = null
  mocks.previewRouter.current = null
  mocks.linkOpener.current = null
  mocks.openLinkedFileInEditor.mockReturnValue({ fileId: 'file-1' })
  vi.stubGlobal('api', { shell: { openUrl: mocks.openUrl } })
  Object.assign(mocks.state, {
    settings: { researchUiEnabled: true },
    activeView: 'research-hub',
    activeWorktreeId: 'wt-1',
    gitStatusByWorktree: { 'wt-1': [change()] },
    getKnownWorktreeById: () => ({ path: '/repo' }),
    openFile
  })
})

describe('opening an HTML file in the hub', () => {
  it('from Changes: the rendered file in an Editor panel, not its diff', () => {
    const result = route({
      kind: 'uncommitted',
      worktreeId: 'wt-1',
      worktreePath: '/repo',
      entry: change()
    })

    expect(result).toEqual({ surface: 'editor', fileId: `file:${REPORT.filePath}` })
    expect(openFile).toHaveBeenCalledWith(
      expect.objectContaining({ filePath: REPORT.filePath, mode: 'edit', language: 'html' }),
      expect.objectContaining({ preview: false, focusEditor: false })
    )
    expect(openInTabs).not.toHaveBeenCalled()
    expect(mocks.openResearchPanel).toHaveBeenCalledWith(
      { kind: 'editor', target: `file:${REPORT.filePath}` },
      expect.anything()
    )
  })

  it('from Changes, a deleted page still shows its diff', () => {
    openInTabs.mockReturnValue({ surface: 'diff' })
    const deleted = change({ status: 'deleted', area: 'unstaged' })
    mocks.state.gitStatusByWorktree = { 'wt-1': [deleted] }

    route({ kind: 'uncommitted', worktreeId: 'wt-1', worktreePath: '/repo', entry: deleted })

    expect(openInTabs).toHaveBeenCalledWith(expect.objectContaining({ intent: 'diff' }))
  })

  it("from a chat's changed-file chip: the page, rendered, never its diff", () => {
    expect(route(chip())).toEqual({ surface: 'editor', fileId: 'file-1' })
    expect(openInTabs).not.toHaveBeenCalled()
    expect(researchHtmlView(REPORT)).toBe('preview')
  })

  it('a link to a line, or a request for the source, shows the source and remembers it', () => {
    route(chip({ intent: undefined, position: { line: 12, column: null } }))
    expect(researchHtmlView(REPORT)).toBe('source')

    resetResearchHtmlViews()
    route({
      kind: 'file',
      intent: 'source',
      file: { ...REPORT, relativePath: 'reports/index.html', language: 'html', mode: 'edit' }
    })
    expect(researchHtmlView(REPORT)).toBe('source')
  })

  it('"Open in browser" on a Files row or a chat visual: the hub panel, rendered', () => {
    renderHook(() => useResearchFileOpenRouting(true))
    resetResearchHtmlViews()
    route(chip({ intent: 'source' }))
    expect(researchHtmlView(REPORT)).toBe('source')

    expect(mocks.previewRouter.current?.(REPORT)).toBe(true)

    expect(researchHtmlView(REPORT)).toBe('preview')
    expect(mocks.openResearchPanel).toHaveBeenLastCalledWith(
      { kind: 'editor', target: `file:${REPORT.filePath}` },
      expect.anything()
    )
  })

  it("leaves a non-HTML file, or another workspace's, to the Code layout", () => {
    renderHook(() => useResearchFileOpenRouting(true))
    expect(mocks.previewRouter.current?.({ worktreeId: 'wt-1', filePath: '/repo/a.md' })).toBe(
      false
    )
    expect(mocks.previewRouter.current?.({ ...REPORT, worktreeId: 'wt-2' })).toBe(false)
  })
})

describe('a link pressed inside a hub preview', () => {
  it('opens in the system browser, in the main window and a project window', () => {
    renderHook(() => useResearchFileOpenRouting(true))

    expect(mocks.linkOpener.current?.('https://example.com/run/1')).toBe(true)
    expect(mocks.openUrl).toHaveBeenCalledWith('https://example.com/run/1')

    mocks.state.activeView = 'terminal'
    mocks.popOut = true
    expect(mocks.linkOpener.current?.('https://example.com/run/2')).toBe(true)
  })

  it('is left to the Code layout outside the hub', () => {
    renderHook(() => useResearchFileOpenRouting(true))
    mocks.state.activeView = 'terminal'

    expect(mocks.linkOpener.current?.('https://example.com')).toBe(false)
    expect(mocks.openUrl).not.toHaveBeenCalled()
  })
})
