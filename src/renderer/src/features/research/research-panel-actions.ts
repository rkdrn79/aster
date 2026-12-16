import {
  AppWindow,
  ArrowLeftToLine,
  ArrowRightToLine,
  ChevronLeft,
  ChevronRight,
  Columns2,
  ExternalLink,
  Maximize2,
  Minimize2,
  PanelRightClose,
  X,
  XCircle,
  type LucideIcon
} from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { formatOptionalPrimaryShortcutLabel } from '@/hooks/useShortcutLabel'
import { useAppStore } from '@/store'
import type { KeybindingActionId } from '../../../../shared/keybindings'
import type { ResearchWindowPage } from '../../../../shared/research-page-window'
import type { ResearchPanel, ResearchPanelKind } from './research-panel-dock-layout'
import {
  canOpenResearchPageWindows,
  openResearchPageInNewWindow
} from './research-page-window-open'
import {
  moveResearchPanelToNeighbour,
  moveResearchPanelToNewColumn
} from './research-panel-dock-store'
import { closeResearchPanelTabs } from './research-panel-close'
import { collapseResearchPanelDock } from './research-panel-dock-collapse'
import { showResearchPanelTabBeside } from './research-panel-tab-cycle'
import { exitResearchPanelFocus, toggleResearchPanelFocus } from './research-panel-focus'
import { researchPanelFullPage } from './research-panel-full-page'
import { openResearchView } from './research-navigation'

/** The project-window section a panel kind wraps, for the panels that have one. */
const WINDOW_PAGE: Partial<Record<ResearchPanelKind, ResearchWindowPage>> = {
  manuscript: 'research-writing',
  figures: 'research-figures',
  runs: 'research-experiments',
  library: 'research-library',
  rebuttal: 'research-rebuttal'
}

/** Where a panel's tab sits in the dock, which decides what the dock can do with it. */
export type ResearchPanelPlace = {
  /** The column holds more than one tab and the dock has room for another column. */
  canSplit: boolean
  canMoveLeft: boolean
  canMoveRight: boolean
  /** Other tabs share its column. */
  hasSiblings: boolean
  /** Tabs follow it in its column. */
  hasTabsToTheRight: boolean
  /** This panel fills the hub. */
  focused: boolean
  /** It is its column's shown tab, the one ⌘W closes. */
  shown: boolean
}

export type ResearchPanelAction = {
  id: string
  label: string
  icon: LucideIcon
  disabled?: boolean
  /** A rule above this action. */
  separatorBefore?: boolean
  /** The key that does the same, as the person bound it. */
  shortcut?: string
  run: () => void
}

function shortcutOf(actionId: KeybindingActionId): string | undefined {
  return (
    formatOptionalPrimaryShortcutLabel(actionId, useAppStore.getState().keybindings) ?? undefined
  )
}

/**
 * The dock's own actions for one panel, in the order both its tab's right-click menu and the tab
 * bar's "⋯" list them, so the two never differ: its full page, focus, where it sits, closing.
 */
export function researchPanelActions(
  panel: ResearchPanel,
  projectKey: string,
  place: ResearchPanelPlace
): ResearchPanelAction[] {
  const options = { projectKey }
  const fullPage = researchPanelFullPage(panel.kind)
  const actions: ResearchPanelAction[] = []
  if (fullPage) {
    actions.push({
      id: 'full-page',
      label: translate('research.panels.openFullPage', 'Open full page'),
      icon: ExternalLink,
      run: () => openResearchView(fullPage)
    })
  }
  const windowPage = WINDOW_PAGE[panel.kind]
  if (windowPage && canOpenResearchPageWindows()) {
    actions.push({
      id: 'window',
      label: translate('research.tree.openInWindow', 'Open in new window'),
      icon: AppWindow,
      run: () => openResearchPageInNewWindow(windowPage)
    })
  }
  actions.push({
    id: 'focus',
    label: place.focused
      ? translate('research.panels.exitFocus', 'Back to the chat')
      : translate('research.panels.focus', 'Focus this panel'),
    icon: place.focused ? Minimize2 : Maximize2,
    // Why exit, not toggle: the focused column's shown tab may not be the panel that was focused.
    run: () =>
      place.focused ? exitResearchPanelFocus() : toggleResearchPanelFocus(projectKey, panel.id)
  })
  actions.push({
    id: 'collapse-dock',
    label: translate('research.panels.collapse', 'Collapse panels'),
    icon: PanelRightClose,
    shortcut: shortcutOf('research.panels.toggleDock'),
    run: () => collapseResearchPanelDock(projectKey)
  })
  actions.push({
    id: 'beside',
    label: translate('research.panels.openBeside', 'Open beside'),
    icon: Columns2,
    disabled: !place.canSplit,
    separatorBefore: true,
    run: () => moveResearchPanelToNewColumn(panel.id, options)
  })
  if (place.canMoveLeft) {
    actions.push({
      id: 'move-left',
      label: translate('research.panels.moveLeft', 'Move to the left column'),
      icon: ArrowLeftToLine,
      run: () => moveResearchPanelToNeighbour(panel.id, -1, options)
    })
  }
  if (place.canMoveRight) {
    actions.push({
      id: 'move-right',
      label: translate('research.panels.moveRight', 'Move to the right column'),
      icon: ArrowRightToLine,
      run: () => moveResearchPanelToNeighbour(panel.id, 1, options)
    })
  }
  if (place.hasSiblings) {
    actions.push(
      {
        id: 'previous-tab',
        label: translate('research.panels.previousTab', 'Previous tab'),
        icon: ChevronLeft,
        separatorBefore: true,
        shortcut: shortcutOf('research.panels.previousTab'),
        run: () => showResearchPanelTabBeside(projectKey, panel.id, -1)
      },
      {
        id: 'next-tab',
        label: translate('research.panels.nextTab', 'Next tab'),
        icon: ChevronRight,
        shortcut: shortcutOf('research.panels.nextTab'),
        run: () => showResearchPanelTabBeside(projectKey, panel.id, 1)
      }
    )
  }
  actions.push({
    id: 'close',
    label: translate('research.panels.closePanel', 'Close panel'),
    icon: X,
    separatorBefore: true,
    shortcut: place.shown ? shortcutOf('tab.close') : undefined,
    run: () => closeResearchPanelTabs(panel.id, projectKey)
  })
  if (place.hasSiblings) {
    actions.push({
      id: 'close-others',
      label: translate('research.panels.closeOthers', 'Close other tabs'),
      icon: XCircle,
      run: () => closeResearchPanelTabs(panel.id, projectKey, 'others')
    })
  }
  if (place.hasTabsToTheRight) {
    actions.push({
      id: 'close-right',
      label: translate('research.panels.closeToTheRight', 'Close tabs to the right'),
      icon: XCircle,
      run: () => closeResearchPanelTabs(panel.id, projectKey, 'right')
    })
  }
  return actions
}
