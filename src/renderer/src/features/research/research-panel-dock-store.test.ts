// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const activeProject = vi.hoisted(() => {
  const state: { key: string | null } = { key: 'project-a' }
  return state
})

vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({ activeWorktreeId: 'wt-1', activeWorkspaceExecutionHostId: null })
  }
}))
vi.mock('./research-home-projects', () => ({
  buildResearchHomeProjects: () => [],
  findResearchActiveProject: () => ({
    project: activeProject.key ? { key: activeProject.key } : null,
    workspace: null
  })
}))

import {
  closeResearchPanel,
  openResearchPanel,
  readResearchPanelDockLayouts,
  researchPanelDockLayout,
  RESEARCH_PANEL_DOCK_STORAGE_KEY,
  setResearchPanelDockWidth,
  useResearchPanelDock
} from './research-panel-dock-store'

beforeEach(() => {
  localStorage.clear()
  useResearchPanelDock.setState({ layouts: {} })
  activeProject.key = 'project-a'
})
afterEach(() => localStorage.clear())

describe('research panel dock store', () => {
  it('opens panels in the open project and saves the layout per project', () => {
    const figures = openResearchPanel({ kind: 'figures', target: 'encoder' })
    openResearchPanel({ kind: 'runs' }, { projectKey: 'project-b' })
    expect(figures).not.toBeNull()
    expect(researchPanelDockLayout('project-a').panels[figures!]).toMatchObject({
      kind: 'figures',
      target: 'encoder'
    })
    expect(
      Object.values(researchPanelDockLayout('project-b').panels).map((panel) => panel.kind)
    ).toEqual(['runs'])

    const saved = readResearchPanelDockLayouts()
    expect(Object.keys(saved)).toEqual(['project-a', 'project-b'])
    expect(saved['project-a'].columns[0].panelIds).toEqual([figures])
  })

  it('falls back to the workspace when the project is unknown', () => {
    activeProject.key = null
    openResearchPanel({ kind: 'library' })
    expect(Object.keys(researchPanelDockLayout('wt-1').panels)).toHaveLength(1)
  })

  it('closes panels and keeps the dock width across reloads', () => {
    const id = openResearchPanel({ kind: 'manuscript' })!
    setResearchPanelDockWidth(712.4)
    closeResearchPanel(id)
    const reloaded = readResearchPanelDockLayouts()['project-a']
    expect(reloaded.columns).toEqual([])
    expect(reloaded.width).toBe(712)
  })

  it('keeps a dock another window saved since this one loaded', () => {
    openResearchPanel({ kind: 'figures' })
    const saved = readResearchPanelDockLayouts()
    localStorage.setItem(
      RESEARCH_PANEL_DOCK_STORAGE_KEY,
      JSON.stringify({ ...saved, 'project-side': { ...saved['project-a'], width: 480 } })
    )
    openResearchPanel({ kind: 'library' })
    expect(Object.keys(readResearchPanelDockLayouts())).toContain('project-side')
    expect(researchPanelDockLayout('project-side').width).toBe(480)
    expect(Object.keys(researchPanelDockLayout('project-a').panels)).toHaveLength(2)
  })

  it('reads a corrupt store as empty docks', () => {
    localStorage.setItem(RESEARCH_PANEL_DOCK_STORAGE_KEY, '{not json')
    expect(readResearchPanelDockLayouts()).toEqual({})
    localStorage.setItem(RESEARCH_PANEL_DOCK_STORAGE_KEY, JSON.stringify({ x: { columns: 3 } }))
    expect(readResearchPanelDockLayouts().x.columns).toEqual([])
  })
})
