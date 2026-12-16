import type { ResearchPanelKind } from './research-panel-dock-layout'
import type { ResearchPage } from './research-navigation'

/**
 * The full page each panel kind wraps, which "Open full page" shows in the panel's place. Files,
 * Terminal, Changes, an editor, the Graph and project memory have none: Focus fills the hub with them
 * instead.
 */
export function researchPanelFullPage(kind: ResearchPanelKind): ResearchPage | null {
  switch (kind) {
    case 'manuscript':
      return 'research-writing'
    case 'figures':
      return 'research-figures'
    case 'runs':
      // Why the list page: it holds the plan and the new-Experiment flow the panel leaves out.
      return 'research-experiments'
    case 'experiment':
      return 'research-runs'
    case 'library':
      return 'research-library'
    case 'rebuttal':
      return 'research-rebuttal'
    case 'graph':
    case 'memory':
      // Why none: they have no page of their own, and the hub is the page they already sit on, so
      // "Open full page" would show the same hub; Focus fills it with the panel instead.
      return null
    case 'files':
    case 'terminal':
    case 'changes':
    case 'editor':
      return null
  }
}
