// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const toast = vi.hoisted(() => Object.assign(vi.fn(), { message: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      activeWorktreeId: null,
      activeWorkspaceExecutionHostId: null,
      openFiles: []
    })
  }
}))
vi.mock('./research-home-projects', () => ({
  buildResearchHomeProjects: () => [],
  findResearchActiveProject: () => ({ project: null, workspace: null })
}))

import { closeResearchPanelTabs } from './research-panel-close'
import { useClosedResearchPanels } from './research-panel-closed-stack'
import {
  nextClosedResearchPanel,
  openResearchPanel,
  reopenClosedResearchPanel,
  researchPanelDockLayout,
  useResearchPanelDock
} from './research-panel-dock-store'

const PROJECT = 'project-a'
const options = { projectKey: PROJECT }

function idOf(kind: string): string {
  const panel = Object.values(researchPanelDockLayout(PROJECT).panels).find(
    (entry) => entry.kind === kind
  )
  if (!panel) {
    throw new Error(`no ${kind} panel`)
  }
  return panel.id
}

function kindsByColumn(): string[][] {
  const layout = researchPanelDockLayout(PROJECT)
  return layout.columns.map((column) => column.panelIds.map((id) => layout.panels[id].kind))
}

beforeEach(() => {
  localStorage.clear()
  useResearchPanelDock.setState({ layouts: {} })
  useClosedResearchPanels.setState({ byProject: {} })
  toast.mockReset()
  toast.message.mockReset()
})

describe('closing panels and ⌘⇧T', () => {
  it('closes without a toast, and reopening puts the panel back where it sat', () => {
    openResearchPanel({ kind: 'manuscript' }, options)
    openResearchPanel({ kind: 'figures', target: 'encoder' }, options)
    openResearchPanel({ kind: 'library' }, options)
    closeResearchPanelTabs(idOf('figures'), PROJECT)
    expect(toast).not.toHaveBeenCalled()
    expect(kindsByColumn()).toEqual([['manuscript', 'library']])
    const reopened = reopenClosedResearchPanel(options)
    expect(kindsByColumn()).toEqual([['manuscript', 'figures', 'library']])
    expect(researchPanelDockLayout(PROJECT).panels[reopened ?? ''].target).toBe('encoder')
    expect(reopenClosedResearchPanel(options)).toBeNull()
  })

  it('brings tabs closed together back one per press, each at its own place', () => {
    openResearchPanel({ kind: 'manuscript' }, options)
    openResearchPanel({ kind: 'figures' }, options)
    openResearchPanel({ kind: 'library' }, options)
    openResearchPanel({ kind: 'rebuttal' }, options)
    closeResearchPanelTabs(idOf('figures'), PROJECT, 'others')
    expect(kindsByColumn()).toEqual([['figures']])
    reopenClosedResearchPanel(options)
    reopenClosedResearchPanel(options)
    reopenClosedResearchPanel(options)
    expect(kindsByColumn()).toEqual([['manuscript', 'figures', 'library', 'rebuttal']])
  })

  it('skips a closed panel that is open again, and keeps each project apart', () => {
    openResearchPanel({ kind: 'manuscript' }, options)
    openResearchPanel({ kind: 'library' }, options)
    closeResearchPanelTabs(idOf('manuscript'), PROJECT)
    closeResearchPanelTabs(idOf('library'), PROJECT)
    openResearchPanel({ kind: 'library' }, options)
    expect(nextClosedResearchPanel(PROJECT)?.entry.kind).toBe('manuscript')
    expect(nextClosedResearchPanel('project-b')).toBeNull()
    reopenClosedResearchPanel(options)
    expect(kindsByColumn().flat().sort()).toEqual(['library', 'manuscript'])
  })

  it('remembers a column that went with its last tab and gives it back', () => {
    openResearchPanel({ kind: 'manuscript' }, options)
    openResearchPanel({ kind: 'figures' }, { ...options, placement: 'side' })
    closeResearchPanelTabs(idOf('figures'), PROJECT)
    expect(kindsByColumn()).toEqual([['manuscript']])
    reopenClosedResearchPanel(options)
    expect(kindsByColumn()).toEqual([['manuscript'], ['figures']])
  })
})
