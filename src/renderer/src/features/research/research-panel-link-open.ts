import type { AsterPanelLink } from '../../../../shared/aster-panel-link'
import { useAppStore } from '@/store'
import { openResearchPanel } from './research-panel-dock-store'
import { openResearchView } from './research-navigation'
import { openResearchHubTerminalHere } from './research-hub-terminal-tabs'

/**
 * A click on a chat's panel link: opens that panel in the project's hub, where panels live. A
 * terminal link opens a new terminal tab: terminals are tabs since 1.4.3 left the Terminal space.
 */
export function openResearchPanelLink(link: AsterPanelLink): void {
  const state = useAppStore.getState()
  if (!state.activeWorktreeId) {
    return
  }
  if (link.kind === 'terminal' && openResearchHubTerminalHere()) {
    return
  }
  openResearchPanel({ kind: link.kind, target: link.target })
  if (state.activeView !== 'research-hub') {
    openResearchView('research-hub')
  }
}
