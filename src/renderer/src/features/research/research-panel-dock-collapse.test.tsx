// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'

vi.mock('@/store', () => ({
  useAppStore: Object.assign(
    (select: (state: { keybindings: undefined }) => unknown) => select({ keybindings: undefined }),
    {
      getState: () => ({
        activeWorktreeId: 'project-a',
        activeWorkspaceExecutionHostId: null,
        openFiles: [],
        keybindings: undefined
      })
    }
  )
}))
vi.mock('@/lib/shortcut-platform', () => ({ getShortcutPlatform: () => 'darwin' }))
vi.mock('./research-home-projects', () => ({
  buildResearchHomeProjects: () => [],
  findResearchActiveProject: () => ({ project: null, workspace: null })
}))

import { RESEARCH_HUB_CHAT_PANEL_ID } from './ResearchHubChatTab'
import { ResearchPanelDockToggle } from './ResearchPanelDockToggle'
import { useClosedResearchPanels } from './research-panel-closed-stack'
import {
  collapseResearchPanelDock,
  expandResearchPanelDock,
  toggleResearchPanelDock
} from './research-panel-dock-collapse'
import { closeResearchPanelTabs } from './research-panel-close'
import {
  openResearchPanel,
  readResearchPanelDockLayouts,
  reopenClosedResearchPanel,
  researchPanelDockLayout,
  useResearchPanelDock
} from './research-panel-dock-store'
import { toggleResearchPanelFocus, useResearchPanelFocus } from './research-panel-focus'

const PROJECT = 'project-a'
const options = { projectKey: PROJECT }
const frames = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60))

function Hub(): React.JSX.Element {
  return (
    <>
      <div id={RESEARCH_HUB_CHAT_PANEL_ID}>
        <div data-native-chat-root="true">
          <textarea aria-label="Chat composer" />
        </div>
      </div>
      <div data-research-panel-dock="">
        <textarea aria-label="TeX source" />
      </div>
    </>
  )
}

beforeEach(() => {
  localStorage.clear()
  useResearchPanelDock.setState({ layouts: {} })
  useClosedResearchPanels.setState({ byProject: {} })
  useResearchPanelFocus.setState({ focused: null })
  openResearchPanel({ kind: 'manuscript' }, options)
  openResearchPanel({ kind: 'figures' }, { ...options, placement: 'side' })
})
afterEach(cleanup)

describe('folding the panel dock', () => {
  it('keeps the dock as it was, survives a restart, and unfolds to the same layout', () => {
    const before = researchPanelDockLayout(PROJECT)
    toggleResearchPanelDock(PROJECT)
    expect(researchPanelDockLayout(PROJECT).collapsed).toBe(true)
    // A restart reads the saved docks back.
    expect(readResearchPanelDockLayouts()[PROJECT].collapsed).toBe(true)
    toggleResearchPanelDock(PROJECT)
    expect(researchPanelDockLayout(PROJECT)).toEqual(before)
  })

  it('unfolds by itself when a panel is summoned, and for a reopen', () => {
    collapseResearchPanelDock(PROJECT)
    openResearchPanel({ kind: 'library' }, options)
    expect(researchPanelDockLayout(PROJECT).collapsed).toBe(false)
    const library = Object.values(researchPanelDockLayout(PROJECT).panels).find(
      (panel) => panel.kind === 'library'
    )
    closeResearchPanelTabs(library?.id ?? '', PROJECT)
    collapseResearchPanelDock(PROJECT)
    reopenClosedResearchPanel(options)
    expect(researchPanelDockLayout(PROJECT).collapsed).toBe(false)
  })

  it('takes a panel out of Focus before it folds', () => {
    const [first] = Object.keys(researchPanelDockLayout(PROJECT).panels)
    toggleResearchPanelFocus(PROJECT, first)
    collapseResearchPanelDock(PROJECT)
    expect(useResearchPanelFocus.getState().focused).toBeNull()
  })

  it('moves the keyboard from the dock to the composer, and back on unfold', async () => {
    render(<Hub />)
    const source = screen.getByLabelText('TeX source')
    source.focus()
    collapseResearchPanelDock(PROJECT)
    await frames()
    expect(document.activeElement).toBe(screen.getByLabelText('Chat composer'))
    expandResearchPanelDock(PROJECT)
    await frames()
    expect(document.activeElement).toBe(source)
  })

  it('leaves the keyboard where it is when a link unfolds the dock', async () => {
    render(<Hub />)
    screen.getByLabelText('TeX source').focus()
    collapseResearchPanelDock(PROJECT)
    await frames()
    openResearchPanel({ kind: 'library' }, options)
    await frames()
    expect(document.activeElement).toBe(screen.getByLabelText('Chat composer'))
  })
})

describe('the header toggle', () => {
  it('folds from the header and shows the folded count, and hides with no panels', () => {
    const { rerender } = render(
      <TooltipProvider>
        <ResearchPanelDockToggle projectKey={PROJECT} layout={researchPanelDockLayout(PROJECT)} />
      </TooltipProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Collapse panels' }))
    rerender(
      <TooltipProvider>
        <ResearchPanelDockToggle projectKey={PROJECT} layout={researchPanelDockLayout(PROJECT)} />
      </TooltipProvider>
    )
    const expand = screen.getByRole('button', { name: 'Expand panels (2 hidden)' })
    expect(expand.textContent).toBe('2')
    rerender(
      <TooltipProvider>
        <ResearchPanelDockToggle projectKey={PROJECT} layout={researchPanelDockLayout('none')} />
      </TooltipProvider>
    )
    expect(screen.queryByRole('button')).toBeNull()
  })
})
