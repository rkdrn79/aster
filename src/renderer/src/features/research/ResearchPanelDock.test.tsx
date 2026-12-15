// @vitest-environment happy-dom
import { createPortal } from 'react-dom'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { ResearchPanel } from './research-panel-dock-layout'

vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({ activeWorktreeId: null, activeWorkspaceExecutionHostId: null })
  }
}))
vi.mock('./research-home-projects', () => ({
  buildResearchHomeProjects: () => [],
  findResearchActiveProject: () => ({ project: null, workspace: null })
}))
const navigation = vi.hoisted(() => ({ openResearchView: vi.fn() }))
vi.mock('./research-navigation', () => navigation)
// Why: the pages behind panels need the whole app; the dock only decides what mounts and shows.
vi.mock('./ResearchPanelContent', () => ({
  ResearchPanelContent: ({
    panel,
    visible,
    mounted,
    toolbar
  }: {
    panel: ResearchPanel
    visible: boolean
    mounted: boolean
    toolbar: HTMLElement | null
  }) =>
    mounted ? (
      <div data-testid={`panel-${panel.kind}`} data-visible={visible ? 'true' : 'false'}>
        {toolbar
          ? createPortal(<button type="button">{`${panel.kind} action`}</button>, toolbar)
          : null}
      </div>
    ) : null
}))

import { MIN_COLUMN_PX, ResearchPanelDock, researchPanelDockMinWidth } from './ResearchPanelDock'
import { useResearchPanelFocus, useFocusedResearchPanel } from './research-panel-focus'
import {
  openResearchPanel,
  useResearchPanelDock,
  useResearchPanelDockLayout
} from './research-panel-dock-store'

const PROJECT = 'project-a'

function Dock(): React.JSX.Element | null {
  const layout = useResearchPanelDockLayout(PROJECT)
  const focusedPanelId = useFocusedResearchPanel(PROJECT, (id) => id in layout.panels)
  return (
    <TooltipProvider>
      <ResearchPanelDock projectKey={PROJECT} layout={layout} focusedPanelId={focusedPanelId} />
    </TooltipProvider>
  )
}

beforeEach(() => {
  localStorage.clear()
  useResearchPanelDock.setState({ layouts: {} })
  useResearchPanelFocus.setState({ focused: null })
})
afterEach(cleanup)

it('mounts a panel the first time it is shown and keeps it paused behind another tab', () => {
  act(() => {
    openResearchPanel({ kind: 'manuscript' }, { projectKey: PROJECT })
    openResearchPanel({ kind: 'figures' }, { projectKey: PROJECT })
  })
  render(<Dock />)
  expect(screen.queryByTestId('panel-manuscript')).toBeNull()
  expect(screen.getByTestId('panel-figures').dataset.visible).toBe('true')

  // Why "Writing": the tab is named as the tree row that opens it.
  fireEvent.click(screen.getByRole('tab', { name: 'Writing' }))
  expect(screen.getByTestId('panel-manuscript').dataset.visible).toBe('true')
  expect(screen.getByTestId('panel-figures').dataset.visible).toBe('false')
  expect(screen.getByRole('tab', { name: 'Writing' }).getAttribute('aria-selected')).toBe('true')
})

it('closes a panel from its tab and renders nothing once the dock is empty', () => {
  act(() => {
    openResearchPanel({ kind: 'library' }, { projectKey: PROJECT })
  })
  const view = render(<Dock />)
  const tablist = screen.getByRole('tablist', { name: 'Panels' })
  expect(within(tablist).getAllByRole('tab')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Close Library' }))
  expect(view.container.querySelector('[data-research-panel-dock]')).toBeNull()
})

it('lays columns side by side with a keyboard-resizable gap', () => {
  act(() => {
    openResearchPanel({ kind: 'manuscript' }, { projectKey: PROJECT })
    openResearchPanel({ kind: 'runs' }, { projectKey: PROJECT, placement: 'side' })
  })
  const view = render(<Dock />)
  expect(view.container.querySelectorAll('[data-research-panel-column]')).toHaveLength(2)
  const separator = screen.getByRole('separator', { name: 'Resize panel columns' })
  fireEvent.keyDown(separator, { key: 'ArrowRight' })
  const [left, right] = useResearchPanelDock.getState().layouts[PROJECT].columns
  expect(left.weight).toBeGreaterThan(right.weight)
})

function openThreeColumns(): void {
  act(() => {
    openResearchPanel({ kind: 'manuscript' }, { projectKey: PROJECT })
    openResearchPanel({ kind: 'figures' }, { projectKey: PROJECT, placement: 'side' })
    openResearchPanel({ kind: 'runs' }, { projectKey: PROJECT, placement: 'side' })
  })
}

it('gives every column a real minimum width and scrolls the dock when they do not fit', () => {
  openThreeColumns()
  const view = render(<Dock />)
  const columns = view.container.querySelectorAll<HTMLElement>('[data-research-panel-column]')
  expect(columns).toHaveLength(3)
  for (const column of columns) {
    expect(column.style.minWidth).toBe(`${MIN_COLUMN_PX}px`)
  }
  const dock = view.container.querySelector<HTMLElement>('[data-research-panel-dock]')
  // Why a class check: happy-dom does no layout, so the fallback is asserted as its styling.
  expect(dock?.className).toContain('overflow-x-auto')
  expect(researchPanelDockMinWidth(1)).toBe(MIN_COLUMN_PX + 8)
  expect(researchPanelDockMinWidth(3)).toBe(3 * MIN_COLUMN_PX + 2 * 8 + 8)
})

function dockWidth(view: ReturnType<typeof render>, width: number): void {
  const dock = view.container.querySelector<HTMLElement>('[data-research-panel-dock]')
  if (!dock) {
    throw new Error('no dock')
  }
  dock.getBoundingClientRect = () => new DOMRect(0, 0, width, 0)
}

it('never resizes a column below its minimum share of the dock', () => {
  openThreeColumns()
  const view = render(<Dock />)
  dockWidth(view, 1200)
  const separator = screen.getAllByRole('separator', { name: 'Resize panel columns' })[0]
  for (let press = 0; press < 40; press += 1) {
    fireEvent.keyDown(separator, { key: 'ArrowLeft' })
  }
  const [first, second] = useResearchPanelDock.getState().layouts[PROJECT].columns
  // The first column keeps at least 240 px of the 1176 px the columns share (weights sum to 3).
  expect(first.weight).toBeGreaterThanOrEqual((MIN_COLUMN_PX / 1176) * 3 - 1e-6)
  expect(second.weight).toBeGreaterThan(first.weight)
})

it('leaves the weights alone when the dock is too narrow for every minimum', () => {
  openThreeColumns()
  const view = render(<Dock />)
  dockWidth(view, 600)
  const separator = screen.getAllByRole('separator', { name: 'Resize panel columns' })[0]
  fireEvent.keyDown(separator, { key: 'ArrowRight' })
  const weights = useResearchPanelDock.getState().layouts[PROJECT].columns.map((c) => c.weight)
  expect(weights).toEqual([1, 1, 1])
})

it("opens a panel's full page from its options menu", () => {
  act(() => {
    openResearchPanel({ kind: 'manuscript' }, { projectKey: PROJECT })
  })
  render(<Dock />)
  const trigger = screen.getByRole('button', { name: 'Panel options' })
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
  fireEvent.click(screen.getByRole('menuitem', { name: 'Open full page' }))
  expect(navigation.openResearchView).toHaveBeenCalledWith('research-writing')
})

it("puts the shown panel's controls in its tab bar, not in a row above the panel", () => {
  act(() => {
    openResearchPanel({ kind: 'manuscript' }, { projectKey: PROJECT })
    openResearchPanel({ kind: 'figures' }, { projectKey: PROJECT })
  })
  const view = render(<Dock />)
  const toolbar = view.container.querySelector<HTMLElement>('[data-research-panel-toolbar]')
  expect(toolbar).not.toBeNull()
  // Only the shown tab's controls: the hidden panel keeps its state but leaves the bar alone.
  expect(within(toolbar!).getByRole('button', { name: 'figures action' })).toBeTruthy()
  expect(within(toolbar!).queryByRole('button', { name: 'manuscript action' })).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: 'Writing' }))
  expect(within(toolbar!).getByRole('button', { name: 'manuscript action' })).toBeTruthy()
  expect(within(toolbar!).queryByRole('button', { name: 'figures action' })).toBeNull()
})

it('fills the hub with one panel on focus and brings the other columns back', () => {
  openThreeColumns()
  const view = render(<Dock />)
  const columns = (): HTMLElement[] => [
    ...view.container.querySelectorAll<HTMLElement>('[data-research-panel-column]')
  ]
  const focus = within(columns()[1]).getByRole('button', { name: 'Focus this panel' })
  expect(focus.getAttribute('aria-keyshortcuts')).toMatch(/Period/)
  fireEvent.click(focus)
  expect(columns().map((column) => column.classList.contains('hidden'))).toEqual([
    true,
    false,
    true
  ])
  expect(screen.queryAllByRole('separator', { name: 'Resize panel columns' })).toHaveLength(0)
  fireEvent.click(within(columns()[1]).getByRole('button', { name: 'Back to the chat' }))
  expect(columns().some((column) => column.classList.contains('hidden'))).toBe(false)
  expect(screen.getAllByRole('separator', { name: 'Resize panel columns' })).toHaveLength(2)
})
