import {
  BookMarked,
  BookOpen,
  ChartLine,
  FilePenLine,
  FlaskConical,
  FolderTree,
  MessageSquareReply,
  Shapes,
  SquareTerminal,
  Workflow,
  type LucideIcon
} from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { ASTER_PANEL_KINDS } from '../../../../shared/aster-panel-link'
import type { ResearchPanelKind } from './research-panel-dock-layout'

/** The "+ panel" menu's order: the paper first, then results, reading, and tools. */
export const RESEARCH_PANEL_MENU_KINDS: readonly ResearchPanelKind[] = ASTER_PANEL_KINDS

export const RESEARCH_PANEL_ICONS: Record<ResearchPanelKind, LucideIcon> = {
  manuscript: FilePenLine,
  figures: Shapes,
  runs: ChartLine,
  graph: Workflow,
  experiment: FlaskConical,
  library: BookOpen,
  rebuttal: MessageSquareReply,
  memory: BookMarked,
  files: FolderTree,
  terminal: SquareTerminal
}

export function researchPanelLabel(kind: ResearchPanelKind): string {
  switch (kind) {
    case 'manuscript':
      // Why Writing: the tree row that opens this panel is Writing, and a tab should match it.
      return translate('research.panels.kind.manuscript', 'Writing')
    case 'figures':
      return translate('research.panels.kind.figures', 'Figures')
    case 'runs':
      return translate('research.panels.kind.runs', 'Runs')
    case 'graph':
      return translate('research.panels.kind.graph', 'Graph')
    case 'experiment':
      return translate('research.panels.kind.experiment', 'Experiment notebook')
    case 'library':
      return translate('research.panels.kind.library', 'Library')
    case 'rebuttal':
      return translate('research.panels.kind.rebuttal', 'Rebuttal')
    case 'memory':
      return translate('research.panels.kind.memory', 'Project memory')
    case 'files':
      return translate('research.panels.kind.files', 'Files')
    case 'terminal':
      return translate('research.panels.kind.terminal', 'Terminal')
  }
}
