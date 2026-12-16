import { withAsterContext } from '../../../../shared/aster-context-block'
import {
  researchPanelColumnOf,
  type ResearchPanel,
  type ResearchPanelDockLayout,
  type ResearchPanelKind
} from './research-panel-dock-layout'

/** English, like the rest of what Aster tells the agent; the UI labels are localized separately. */
const KIND_NOUNS: Record<ResearchPanelKind, string> = {
  manuscript: 'manuscript',
  figures: 'figures',
  runs: 'experiments',
  graph: 'research graph',
  experiment: 'experiment notebook',
  library: 'library',
  rebuttal: 'rebuttal',
  memory: 'project memory',
  files: 'file explorer',
  terminal: 'terminal',
  changes: 'source control',
  editor: 'editor'
}

export const RESEARCH_PANEL_CONTEXT_LABEL = 'open panels'

function describe(panel: ResearchPanel, subjects: Readonly<Record<string, string>>): string {
  const subject = subjects[panel.id]
  return subject
    ? `${subject} (${KIND_NOUNS[panel.kind]} panel)`
    : `${KIND_NOUNS[panel.kind]} panel`
}

/**
 * What the person has open beside the chat, as plain lines: the panel they used last first, then
 * the rest. Null with no panels open. It tells the agent what they are looking at; it is never a
 * request, and it does not pick a skill.
 */
export function researchPanelContextBody(
  layout: ResearchPanelDockLayout,
  subjects: Readonly<Record<string, string>>
): string | null {
  const focusedColumn =
    layout.columns.find((column) => column.id === layout.focusedColumnId) ?? layout.columns[0]
  if (!focusedColumn) {
    return null
  }
  const viewing = layout.panels[focusedColumn.activeId]
  const shown = layout.columns
    .filter((column) => column.id !== focusedColumn.id)
    .map((column) => layout.panels[column.activeId])
    .filter((panel): panel is ResearchPanel => Boolean(panel))
  const background = layout.columns
    .flatMap((column) => column.panelIds.filter((id) => id !== column.activeId))
    .map((id) => layout.panels[id])
    .filter((panel): panel is ResearchPanel => Boolean(panel))
  const lines: string[] = []
  if (layout.collapsed) {
    // Why: a folded dock is not on screen, so the person is looking at the chat alone.
    const open = [viewing, ...shown, ...background].filter((panel): panel is ResearchPanel =>
      Boolean(panel)
    )
    lines.push(
      `open but folded away, not on screen: ${open.map((panel) => describe(panel, subjects)).join('; ')}`
    )
  } else if (viewing) {
    lines.push(`viewing: ${describe(viewing, subjects)}`)
  }
  if (!layout.collapsed && shown.length > 0) {
    lines.push(`also on screen: ${shown.map((panel) => describe(panel, subjects)).join('; ')}`)
  }
  if (!layout.collapsed && background.length > 0) {
    lines.push(
      `open in background tabs: ${background.map((panel) => describe(panel, subjects)).join('; ')}`
    )
  }
  if (lines.length === 0) {
    return null
  }
  lines.push(
    'The person opened these panels themselves. Treat them as context only; do not open, close or rearrange panels. You may offer links like aster://panel/figures?target=<slug>.'
  )
  return lines.join('\n')
}

/** The person's message with the open panels attached, or unchanged when no panel is open. */
export function withResearchPanelContext(
  text: string,
  layout: ResearchPanelDockLayout,
  subjects: Readonly<Record<string, string>>
): string {
  const body = researchPanelContextBody(layout, subjects)
  return body ? withAsterContext(text, { label: RESEARCH_PANEL_CONTEXT_LABEL, body }) : text
}

/** Whether a panel is the one shown in its column. */
export function researchPanelIsShown(layout: ResearchPanelDockLayout, panelId: string): boolean {
  return researchPanelColumnOf(layout, panelId)?.activeId === panelId
}
