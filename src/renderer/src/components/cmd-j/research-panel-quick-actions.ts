import { PanelRightClose, PanelRightOpen } from 'lucide-react'
import type { KeybindingOverrides } from '../../../../shared/keybindings'
import { translate } from '@/i18n/i18n'
import { formatOptionalPrimaryShortcutLabel } from '@/hooks/useShortcutLabel'
import { useAppStore } from '@/store'
import { toggleResearchPanelDock } from '@/features/research/research-panel-dock-collapse'
import { openResearchPanel } from '@/features/research/research-panel-dock-store'
import { RESEARCH_PANEL_ICONS, researchPanelLabel } from '@/features/research/research-panel-kinds'
import { openResearchView } from '@/features/research/research-navigation'
import type { ResearchHomeProject } from '@/features/research/research-home-projects'
import { openResearchProjectFromStore } from '@/features/research/research-page-shortcuts'
import { openResearchProjectPanel } from '@/features/research/research-sidebar-open'
import { destination, listed } from './research-quick-action-builders'
import type { CmdJQuickAction } from './quick-actions'

function panelAction(
  kind: 'graph' | 'memory',
  activeProject: ResearchHomeProject | null | undefined,
  description: string,
  keywords: string[]
): CmdJQuickAction {
  return listed(
    destination(
      kind,
      researchPanelLabel(kind),
      description,
      RESEARCH_PANEL_ICONS[kind],
      keywords,
      () => {
        const project = activeProject ?? openResearchProjectFromStore()
        if (project) {
          openResearchProjectPanel(project, { kind })
        } else {
          openResearchPanel({ kind })
          openResearchView('research-hub')
        }
      }
    ),
    'research-page'
  )
}

/**
 * The Graph and Project memory under "This project": panels with no sidebar row, which the "+ panel"
 * menu opened until ⌘K listed them.
 */
export function researchProjectPanelActions(
  activeProject: ResearchHomeProject | null | undefined
): CmdJQuickAction[] {
  return [
    panelAction(
      'graph',
      activeProject,
      translate('research.palette.graph', 'Research graphs the agent plans and runs'),
      // Why the English names: the title follows the language (그래프), but the nav nouns are typed
      // in English in every language.
      ['graph', 'workflow', 'plan', 'nodes', 'critical path']
    ),
    panelAction(
      'memory',
      activeProject,
      translate('research.palette.memory', 'Reviewed facts agents carry between sessions'),
      ['project memory', 'memory', 'facts', 'lessons', 'decisions']
    )
  ]
}

export type ResearchPaletteDock = {
  projectKey: string
  panelCount: number
  collapsed: boolean
  keybindings: KeybindingOverrides | undefined
}

/**
 * "Collapse panels" / "Expand panels" for the open project's dock, with its key in the line under
 * the title. Unfolding from another page of the project goes to the hub, where the dock is.
 */
export function researchPanelDockToggleAction(dock: ResearchPaletteDock): CmdJQuickAction {
  const shortcut = formatOptionalPrimaryShortcutLabel(
    'research.panels.toggleDock',
    dock.keybindings
  )
  const description = dock.collapsed
    ? translate(
        'research.palette.expandPanels',
        'Show the {{hidden}} folded panels beside the chat',
        {
          hidden: dock.panelCount
        }
      )
    : translate('research.palette.collapsePanels', 'Fold the panels away; the chat takes the width')
  return destination(
    'panels-toggle',
    dock.collapsed
      ? translate('research.panels.expand', 'Expand panels')
      : translate('research.panels.collapse', 'Collapse panels'),
    shortcut ? `${description} · ${shortcut}` : description,
    dock.collapsed ? PanelRightOpen : PanelRightClose,
    ['panels', 'dock', 'collapse', 'expand', 'fold', 'hide', 'show', '패널', '접기', '펴기'],
    () => {
      const unfolded = toggleResearchPanelDock(dock.projectKey)
      if (unfolded && useAppStore.getState().activeView !== 'research-hub') {
        openResearchView('research-hub')
      }
    }
  )
}
