// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { ResearchPanel } from './research-panel-dock-layout'
import type * as PanelKinds from './research-panel-kinds'

vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      activeView: 'research-hub',
      activeWorktreeId: 'project-a',
      activeWorkspaceExecutionHostId: null,
      openFiles: [],
      keybindings: undefined
    })
  }
}))
vi.mock('@/lib/shortcut-platform', () => ({ getShortcutPlatform: () => 'darwin' }))
vi.mock('./research-home-projects', () => ({
  buildResearchHomeProjects: () => [],
  findResearchActiveProject: () => ({ project: null, workspace: null })
}))
vi.mock('./research-panel-tab-label', async () => {
  const kinds = await vi.importActual<typeof PanelKinds>('./research-panel-kinds')
  return {
    useResearchPanelTabLabel: (panel: ResearchPanel) => kinds.researchPanelLabel(panel.kind),
    useResearchPanelUnsaved: () => false,
    useResearchPanelCount: () => null,
    useResearchPanelShortcut: () => null
  }
})
vi.mock('./ResearchPanelContent', () => ({
  ResearchPanelContent: ({ panel, mounted }: { panel: ResearchPanel; mounted: boolean }) =>
    mounted ? <textarea aria-label={`${panel.kind} body`} /> : null
}))

import { ResearchPanelDock } from './ResearchPanelDock'
import { useClosedResearchPanels } from './research-panel-closed-stack'
import {
  openResearchPanel,
  useResearchPanelDock,
  useResearchPanelDockLayout
} from './research-panel-dock-store'
import { cycleResearchPanelTabOnHistoryChord } from './research-panel-tab-cycle'
import {
  useResearchPanelDockKeys,
  useResearchPanelDockToggleKey
} from './use-research-panel-dock-keys'

const PROJECT = 'project-a'

function Hub(): React.JSX.Element {
  const layout = useResearchPanelDockLayout(PROJECT)
  useResearchPanelDockKeys(PROJECT)
  useResearchPanelDockToggleKey(PROJECT)
  return (
    <TooltipProvider>
      <div data-research-hub="">
        <textarea aria-label="Chat composer" />
        <ResearchPanelDock projectKey={PROJECT} layout={layout} />
      </div>
    </TooltipProvider>
  )
}

function shownKind(): string {
  const layout = useResearchPanelDock.getState().layouts[PROJECT]
  return layout.panels[layout.columns[0].activeId].kind
}

function kinds(): string[] {
  const layout = useResearchPanelDock.getState().layouts[PROJECT]
  return layout.columns[0].panelIds.map((id) => layout.panels[id].kind)
}

beforeEach(() => {
  localStorage.clear()
  useResearchPanelDock.setState({ layouts: {} })
  useClosedResearchPanels.setState({ byProject: {} })
  act(() => {
    openResearchPanel({ kind: 'manuscript' }, { projectKey: PROJECT })
    openResearchPanel({ kind: 'figures' }, { projectKey: PROJECT })
    openResearchPanel({ kind: 'library' }, { projectKey: PROJECT })
  })
})
afterEach(cleanup)

it('⌘⌥→ and ⌘⌥← walk the tabs of the column the keyboard is in, wrapping around', () => {
  render(<Hub />)
  const body = screen.getByLabelText('library body')
  fireEvent.keyDown(body, { key: 'ArrowRight', code: 'ArrowRight', metaKey: true, altKey: true })
  expect(shownKind()).toBe('manuscript')
  fireEvent.keyDown(body, { key: 'ArrowLeft', code: 'ArrowLeft', metaKey: true, altKey: true })
  expect(shownKind()).toBe('library')
})

it('⌘W closes the shown tab and ⌘⇧T in the dock puts it back where it was', () => {
  render(<Hub />)
  act(() => {
    useResearchPanelDock.setState((state) => {
      const layout = state.layouts[PROJECT]
      const figures = layout.columns[0].panelIds[1]
      return {
        layouts: {
          ...state.layouts,
          [PROJECT]: {
            ...layout,
            columns: [{ ...layout.columns[0], activeId: figures }]
          }
        }
      }
    })
  })
  const figures = screen.getByRole('tab', { name: 'Figures' })
  fireEvent.keyDown(figures, { key: 'w', code: 'KeyW', metaKey: true })
  expect(kinds()).toEqual(['manuscript', 'library'])
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Library' }), {
    key: 'T',
    code: 'KeyT',
    metaKey: true,
    shiftKey: true
  })
  expect(kinds()).toEqual(['manuscript', 'figures', 'library'])
})

it('leaves ⌘⇧T and the history chord alone while the keyboard is in the chat', () => {
  render(<Hub />)
  const composer = screen.getByLabelText('Chat composer')
  composer.focus()
  fireEvent.keyDown(composer, { key: 'T', code: 'KeyT', metaKey: true, shiftKey: true })
  expect(kinds()).toEqual(['manuscript', 'figures', 'library'])
  expect(cycleResearchPanelTabOnHistoryChord('forward')).toBe(false)
  screen.getByLabelText('library body').focus()
  expect(cycleResearchPanelTabOnHistoryChord('forward')).toBe(true)
  expect(shownKind()).toBe('manuscript')
})

it('⌘⌥\\ folds the dock from the chat and unfolds it again, but not from a dialog', () => {
  render(<Hub />)
  const composer = screen.getByLabelText('Chat composer')
  const fold = { key: '\\', code: 'Backslash', metaKey: true, altKey: true }
  fireEvent.keyDown(composer, fold)
  expect(useResearchPanelDock.getState().layouts[PROJECT].collapsed).toBe(true)
  fireEvent.keyDown(composer, fold)
  expect(useResearchPanelDock.getState().layouts[PROJECT].collapsed).toBe(false)
  const dialog = document.createElement('div')
  dialog.setAttribute('role', 'dialog')
  const field = document.createElement('input')
  dialog.append(field)
  document.body.append(dialog)
  fireEvent.keyDown(field, fold)
  expect(useResearchPanelDock.getState().layouts[PROJECT].collapsed).toBe(false)
  dialog.remove()
})
