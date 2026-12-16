import {
  BookMarked,
  BookOpen,
  FilePenLine,
  FileCode,
  FlaskConical,
  FolderTree,
  GitCompareArrows,
  MessageSquareReply,
  NotebookText,
  Shapes,
  SquareTerminal,
  Workflow,
  type LucideIcon
} from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type { ResearchPageShortcut } from './research-page-shortcut-order'
import type { ResearchPanelKind } from './research-panel-dock-layout'

/**
 * The "+ panel" menu's order: the sidebar's own (Experiments, Writing, Figures, Rebuttal, Library),
 * then the panels the sidebar does not list, then the tools. An editor opens from a file, so it is
 * not listed.
 */
export const RESEARCH_PANEL_MENU_KINDS: readonly ResearchPanelKind[] = [
  'runs',
  'manuscript',
  'figures',
  'rebuttal',
  'library',
  'experiment',
  'graph',
  'memory',
  'files',
  'terminal',
  'changes'
]

export const RESEARCH_PANEL_ICONS: Record<ResearchPanelKind, LucideIcon> = {
  manuscript: FilePenLine,
  figures: Shapes,
  // Why the flask: the sidebar and the palette name this page Experiments with the same icon.
  runs: FlaskConical,
  graph: Workflow,
  experiment: NotebookText,
  library: BookOpen,
  rebuttal: MessageSquareReply,
  memory: BookMarked,
  files: FolderTree,
  terminal: SquareTerminal,
  changes: GitCompareArrows,
  editor: FileCode
}

export function researchPanelLabel(kind: ResearchPanelKind): string {
  switch (kind) {
    case 'manuscript':
      // Why Writing: the tree row that opens this panel is Writing, and a tab should match it.
      return translate('research.panels.kind.manuscript', 'Writing')
    case 'figures':
      return translate('research.panels.kind.figures', 'Figures')
    case 'runs':
      // Why Experiments: the sidebar row and ⌘K that open this panel say Experiments.
      return translate('research.panels.kind.runs', 'Experiments')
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
    case 'changes':
      return translate('research.panels.kind.changes', 'Changes')
    case 'editor':
      return translate('research.panels.kind.editor', 'Editor')
  }
}

const SIDEBAR_ROWS: Partial<Record<ResearchPanelKind, ResearchPageShortcut>> = {
  runs: 'experiments',
  manuscript: 'writing',
  figures: 'figures',
  rebuttal: 'rebuttal',
  library: 'library',
  terminal: 'terminal'
}

/** The sidebar row a panel kind is opened from, whose number key opens it too. */
export function researchPanelSidebarRow(kind: ResearchPanelKind): ResearchPageShortcut | null {
  return SIDEBAR_ROWS[kind] ?? null
}
