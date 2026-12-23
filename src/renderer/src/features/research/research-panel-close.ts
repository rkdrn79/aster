import { closeResearchPanel } from './research-panel-dock-store'
import {
  closeOtherResearchPanels,
  closeResearchPanelsToTheRight
} from './research-panel-dock-close-many'

export type ResearchPanelClose = 'panel' | 'others' | 'right'

/**
 * Closes a tab (or the others, or those to its right) the person asked to close. No toast: the
 * dock keeps each project's closed panels, and ⌘⇧T in the dock (or `+ Panel`) brings them back.
 */
export function closeResearchPanelTabs(
  panelId: string,
  projectKey: string | null,
  how: ResearchPanelClose = 'panel'
): void {
  const options = { projectKey }
  if (how === 'panel') {
    closeResearchPanel(panelId, options)
  } else if (how === 'others') {
    closeOtherResearchPanels(panelId, options)
  } else {
    closeResearchPanelsToTheRight(panelId, options)
  }
}
