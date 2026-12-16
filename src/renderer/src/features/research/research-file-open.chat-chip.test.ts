// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  WorkspaceFileOpenRequest,
  WorkspaceFileOpenResult,
  WorkspaceFileOpenRouter
} from '@/lib/workspace-file-open'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import type { GitStatusEntry } from '../../../../shared/git-status-types'

const mocks = vi.hoisted(() => {
  const state: Record<string, unknown> = {}
  const router: { current: WorkspaceFileOpenRouter | null } = { current: null }
  const surface: { target: unknown } = { target: null }
  return { state, router, openResearchPanel: vi.fn(), openLinkedFileInEditor: vi.fn(), surface }
})

vi.mock('@/store', () => ({ useAppStore: { getState: () => mocks.state } }))
vi.mock('@/lib/workspace-file-open', () => ({
  setWorkspaceFileOpenRouter: (router: WorkspaceFileOpenRouter | null) => {
    mocks.router.current = router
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
  researchWindowSurfaceTarget: () => mocks.surface.target
}))

import { useResearchFileOpenRouting } from './research-file-open'

const change = (overrides: Partial<GitStatusEntry> = {}): GitStatusEntry => ({
  path: 'src/train.py',
  status: 'modified',
  area: 'unstaged',
  ...overrides
})

type LinkRequest = Extract<WorkspaceFileOpenRequest, { kind: 'link' }>

function linkRequest(overrides: Partial<LinkRequest> = {}): LinkRequest {
  return {
    kind: 'link',
    intent: 'diff',
    file: {
      filePath: '/repo/src/train.py',
      relativePath: 'src/train.py',
      worktreeId: 'wt-1'
    },
    linkIntent: null,
    position: { line: null, column: null },
    isCurrentRequest: () => true,
    executionHostId: LOCAL_EXECUTION_HOST_ID,
    clientLocal: false,
    ...overrides
  }
}

const openInTabs = vi.fn<(request: WorkspaceFileOpenRequest) => WorkspaceFileOpenResult>()

function route(request: WorkspaceFileOpenRequest): WorkspaceFileOpenResult | null {
  renderHook(() => useResearchFileOpenRouting(true))
  return mocks.router.current?.(request, openInTabs) ?? null
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.surface.target = null
  mocks.router.current = null
  openInTabs.mockReturnValue({ surface: 'diff' })
  mocks.openLinkedFileInEditor.mockReturnValue({ fileId: 'file-1' })
  Object.assign(mocks.state, {
    settings: { researchUiEnabled: true },
    activeView: 'research-hub',
    activeWorktreeId: 'wt-1',
    activeFileId: 'diff-1',
    gitStatusByWorktree: { 'wt-1': [change()] },
    getKnownWorktreeById: () => ({ path: '/repo' }),
    openFile: vi.fn()
  })
})

describe('a chat changed-file chip in the hub', () => {
  it('shows the uncommitted diff in an Editor panel', () => {
    expect(route(linkRequest())).toEqual({ surface: 'diff' })
    expect(openInTabs).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'uncommitted',
        intent: 'diff',
        worktreeId: 'wt-1',
        worktreePath: '/repo',
        entry: expect.objectContaining({ path: 'src/train.py', area: 'unstaged' })
      })
    )
    expect(mocks.openResearchPanel).toHaveBeenCalledWith(
      { kind: 'editor', target: 'diff-1' },
      expect.anything()
    )
    expect(mocks.openLinkedFileInEditor).not.toHaveBeenCalled()
  })

  it('prefers the working-tree change over the staged one', () => {
    mocks.state.gitStatusByWorktree = {
      'wt-1': [change({ area: 'staged' }), change({ area: 'unstaged' })]
    }
    route(linkRequest())
    expect(openInTabs).toHaveBeenCalledWith(
      expect.objectContaining({ entry: expect.objectContaining({ area: 'unstaged' }) })
    )
  })

  it('opens the file when git lists no change for it', () => {
    mocks.state.gitStatusByWorktree = { 'wt-1': [change({ path: 'other.py' })] }
    expect(route(linkRequest())).toEqual({ surface: 'editor', fileId: 'file-1' })
    expect(openInTabs).not.toHaveBeenCalled()
    expect(mocks.openLinkedFileInEditor).toHaveBeenCalled()
  })

  it('opens an ordinary link as the file, change or not', () => {
    expect(route(linkRequest({ intent: undefined }))).toEqual({
      surface: 'editor',
      fileId: 'file-1'
    })
    expect(openInTabs).not.toHaveBeenCalled()
  })

  it('opens the file for a path outside the workspace', () => {
    route(
      linkRequest({
        file: {
          filePath: '/elsewhere/train.py',
          relativePath: '/elsewhere/train.py',
          worktreeId: 'wt-1'
        }
      })
    )
    expect(openInTabs).not.toHaveBeenCalled()
    expect(mocks.openLinkedFileInEditor).toHaveBeenCalled()
  })

  it('leaves it to the editor tabs outside the hub', () => {
    mocks.state.activeView = 'terminal'
    expect(route(linkRequest())).toBeNull()
  })
})
