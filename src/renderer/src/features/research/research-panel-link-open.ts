import type { AsterPanelLink } from '../../../../shared/aster-panel-link'
import { useAppStore } from '@/store'
import { openResearchPanel } from './research-panel-dock-store'
import { openResearchView } from './research-navigation'

/** A click on a chat's panel link: opens that panel in the project's hub, where panels live. */
export function openResearchPanelLink(link: AsterPanelLink): void {
  const state = useAppStore.getState()
  if (!state.activeWorktreeId) {
    return
  }
  openResearchPanel({ kind: link.kind, target: link.target })
  if (state.activeView !== 'research-hub') {
    openResearchView('research-hub')
  }
}
