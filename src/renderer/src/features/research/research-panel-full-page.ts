import type { ResearchPanelKind } from './research-panel-dock-layout'
import type { ResearchPage } from './research-navigation'

/** The full page each panel kind wraps, which "Open full page" shows in the panel's place. */
export function researchPanelFullPage(kind: ResearchPanelKind): 'terminal' | ResearchPage {
  switch (kind) {
    case 'manuscript':
      return 'research-writing'
    case 'figures':
      return 'research-figures'
    case 'runs':
      // Why the list page: it holds the plan and the new-Experiment flow the panel leaves out.
      return 'research-experiments'
    case 'graph':
      // Why the list page: a graph has no page of its own; it belongs to the plan and the Runs.
      return 'research-experiments'
    case 'experiment':
      return 'research-runs'
    case 'library':
      return 'research-library'
    case 'rebuttal':
      return 'research-rebuttal'
    case 'memory':
      // Why the hub: project memory has no page of its own; it lives beside the project's chat.
      return 'research-hub'
    case 'files':
    case 'terminal':
      return 'terminal'
  }
}
