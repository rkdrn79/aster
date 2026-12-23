// @vitest-environment happy-dom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      activeWorktreeId: 'wt-1',
      activeWorkspaceExecutionHostId: null,
      openFiles: []
    })
  }
}))
vi.mock('./research-home-projects', () => ({
  buildResearchHomeProjects: () => [],
  findResearchActiveProject: () => ({ project: { key: 'project-a' }, workspace: null })
}))

import {
  hydrateResearchPanelDock,
  openResearchPanel,
  researchPanelDockLayout,
  setResearchPanelDockCollapsed,
  useResearchPanelDock
} from './research-panel-dock-store'
import {
  RESEARCH_PANEL_DOCK_STORAGE_KEY,
  RESEARCH_WINDOW_PANEL_DOCK_STORAGE_KEY
} from './research-panel-dock-storage'
import { markResearchWindowSide, markResearchWindowSurface } from './research-window-surface'
import { buildOwnedEditorFileId } from '@/store/slices/editor/file-ids/editor-file-ids'
import { researchEditorFileOfId } from './research-editor-file-id'

// A project opened in its own window keeps its own dock: the main window's dock for the project is
// where it starts, then folding or rearranging panels in one window leaves the other alone.

const options = { projectKey: 'project-a' }
const FILE_ID = buildOwnedEditorFileId('/p/notes.md', 'wt-1', null)

function kinds(): string[] {
  return Object.values(researchPanelDockLayout('project-a').panels).map((panel) => panel.kind)
}

function savedMainKinds(): string[] {
  const saved = JSON.parse(localStorage.getItem(RESEARCH_PANEL_DOCK_STORAGE_KEY) ?? '{}')
  return Object.values<{ kind: string }>(saved['project-a']?.panels ?? {}).map((p) => p.kind)
}

beforeAll(() => {
  localStorage.clear()
  useResearchPanelDock.setState({ layouts: {} })
  // The main window's dock, as a person left it: Writing, Figures, a file, a diff and a terminal.
  openResearchPanel({ kind: 'manuscript' }, options)
  openResearchPanel({ kind: 'figures' }, { ...options, placement: 'side' })
  openResearchPanel({ kind: 'editor', target: FILE_ID }, options)
  openResearchPanel({ kind: 'editor', target: 'wt-1::diff::unstaged::notes.md' }, options)
  openResearchPanel({ kind: 'terminal', target: 'term-1' }, options)
  expect(savedMainKinds().toSorted()).toEqual([
    'editor',
    'editor',
    'figures',
    'manuscript',
    'terminal'
  ])
  markResearchWindowSurface({ page: 'research-chats', workspaceId: 'wt-1', hostId: 'local' })
  markResearchWindowSide(null)
})
afterAll(() => localStorage.clear())

describe('a project window keeps its own panel dock', () => {
  beforeEach(() => hydrateResearchPanelDock())

  it("starts from the main window's dock: its terminal and its file, not its diff", () => {
    expect(kinds().toSorted()).toEqual(['editor', 'figures', 'manuscript', 'terminal'])
    const targets = Object.values(researchPanelDockLayout('project-a').panels).map((p) => p.target)
    expect(targets).toContain(FILE_ID)
    expect(targets).toContain('term-1')
    // The file's panel opens the file again in this window from its id.
    expect(researchEditorFileOfId(FILE_ID)).toEqual({
      worktreeId: 'wt-1',
      runtimeKey: 'local',
      filePath: '/p/notes.md'
    })
  })

  it("saves its changes apart, so the main window's dock stays as it was", () => {
    openResearchPanel({ kind: 'library' }, options)
    setResearchPanelDockCollapsed(true, options)
    expect(kinds()).toContain('library')
    expect(researchPanelDockLayout('project-a').collapsed).toBe(true)

    expect(savedMainKinds()).not.toContain('library')
    const main = JSON.parse(localStorage.getItem(RESEARCH_PANEL_DOCK_STORAGE_KEY) ?? '{}')
    expect(main['project-a'].collapsed).toBe(false)
    const windows = JSON.parse(localStorage.getItem(RESEARCH_WINDOW_PANEL_DOCK_STORAGE_KEY) ?? '{}')
    expect(Object.keys(windows)).toEqual([`${JSON.stringify('wt-1')}|project-a`])
  })

  it('reopens with its own dock, folded as it left it', () => {
    useResearchPanelDock.setState({ layouts: {} })
    hydrateResearchPanelDock()
    expect(kinds()).toContain('library')
    expect(researchPanelDockLayout('project-a').collapsed).toBe(true)
  })
})
