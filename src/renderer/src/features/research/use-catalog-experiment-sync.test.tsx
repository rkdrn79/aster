// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResearchPanelDockLayout } from './research-panel-dock-layout'

type StoreHandle = { setState(patch: Record<string, unknown>): void }

const mocks = vi.hoisted(() => {
  const handles: { app: StoreHandle | null; dock: StoreHandle | null } = { app: null, dock: null }
  return { readCatalog: vi.fn(), handles }
})

vi.mock('@/store', async () => {
  const { create: createStore } = await import('zustand')
  const useAppStore = createStore(() => ({
    settings: { researchShowExperiments: true },
    activeWorktreeId: 'workspace-1'
  }))
  mocks.handles.app = useAppStore
  return { useAppStore }
})
vi.mock('./research-home-projects', () => ({
  useResearchActiveProject: () => ({ project: { key: 'project-1' }, workspace: null })
}))
vi.mock('./research-panel-dock-store', async () => {
  const { create: createStore } = await import('zustand')
  const layouts: Record<string, ResearchPanelDockLayout> = {}
  const useResearchPanelDock = createStore(() => ({ layouts }))
  mocks.handles.dock = useResearchPanelDock
  return { useResearchPanelDock }
})
vi.mock('./research-project-catalog', () => ({ readProjectCatalog: mocks.readCatalog }))
vi.mock('./research-experiment-catalog-import', () => ({
  syncCatalogExperimentRecords: async () => undefined
}))
vi.mock('./research-catalog-run-import', () => ({ syncCatalogRunRecords: async () => [] }))

import { setResearchSidebarTreeOpen } from './research-sidebar-tree-state'
import { experimentsTreeId } from './research-sidebar-tree-ids'
import { useCatalogExperimentSync } from './use-catalog-experiment-sync'

const context = {
  hostId: 'local' as const,
  workspaceId: 'workspace-1',
  workspacePath: '/tmp/project',
  projectId: null,
  projectName: null,
  workspaceName: null,
  hostLabel: null
}

const runsPanel: ResearchPanelDockLayout = {
  panels: { a: { id: 'a', kind: 'runs', target: null, revision: 0 } },
  columns: [{ id: 'c', panelIds: ['a'], activeId: 'a', weight: 1 }],
  focusedColumnId: 'c',
  width: null,
  collapsed: false
}

let visibility: DocumentVisibilityState = 'visible'

function setVisibility(next: DocumentVisibilityState): void {
  visibility = next
  document.dispatchEvent(new Event('visibilitychange'))
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  mocks.readCatalog.mockReset()
  mocks.readCatalog.mockResolvedValue({ experiments: [] })
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  mocks.handles.app?.setState({ settings: { researchShowExperiments: true } })
  mocks.handles.dock?.setState({ layouts: {} })
  setResearchSidebarTreeOpen(experimentsTreeId('project-1'), false)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('the catalog sync behind the sidebar', () => {
  it('reads no Runs while the Experiments list is folded and no Runs panel shows', async () => {
    renderHook(() => useCatalogExperimentSync(context, true))
    await advance(60_000)
    expect(mocks.readCatalog).not.toHaveBeenCalled()
  })

  it('reads at once and every 10 s while the list is unfolded, and stops when it folds', async () => {
    renderHook(() => useCatalogExperimentSync(context, true))
    act(() => setResearchSidebarTreeOpen(experimentsTreeId('project-1'), true))
    await advance(0)
    expect(mocks.readCatalog).toHaveBeenCalledTimes(1)
    await advance(20_000)
    expect(mocks.readCatalog).toHaveBeenCalledTimes(3)

    act(() => setResearchSidebarTreeOpen(experimentsTreeId('project-1'), false))
    await advance(60_000)
    expect(mocks.readCatalog).toHaveBeenCalledTimes(3)
  })

  it('reads while an Experiments panel shows, even with the list folded', async () => {
    renderHook(() => useCatalogExperimentSync(context, true))
    act(() => mocks.handles.dock?.setState({ layouts: { 'project-1': runsPanel } }))
    await advance(0)
    expect(mocks.readCatalog).toHaveBeenCalledTimes(1)

    act(() =>
      mocks.handles.dock?.setState({ layouts: { 'project-1': { ...runsPanel, collapsed: true } } })
    )
    await advance(60_000)
    expect(mocks.readCatalog).toHaveBeenCalledTimes(1)
  })

  it('stops while the window is hidden and reads again when it shows', async () => {
    act(() => setResearchSidebarTreeOpen(experimentsTreeId('project-1'), true))
    renderHook(() => useCatalogExperimentSync(context, true))
    await advance(0)
    expect(mocks.readCatalog).toHaveBeenCalledTimes(1)

    act(() => setVisibility('hidden'))
    await advance(60_000)
    expect(mocks.readCatalog).toHaveBeenCalledTimes(1)

    act(() => setVisibility('visible'))
    await advance(0)
    expect(mocks.readCatalog).toHaveBeenCalledTimes(2)
  })

  it('reads nothing with Show Experiments off in Settings', async () => {
    act(() => {
      mocks.handles.app?.setState({ settings: { researchShowExperiments: false } })
      setResearchSidebarTreeOpen(experimentsTreeId('project-1'), true)
      mocks.handles.dock?.setState({ layouts: { 'project-1': runsPanel } })
    })
    renderHook(() => useCatalogExperimentSync(context, true))
    await advance(60_000)
    expect(mocks.readCatalog).not.toHaveBeenCalled()
  })
})
