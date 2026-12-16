import { create } from 'zustand'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type {
  ResearchPanel,
  ResearchPanelDockLayout,
  ResearchPanelKind
} from './research-panel-dock-layout'

/** The open file behind an Editor panel, as `openFile` takes it back. */
export type ClosedResearchEditorFile = Omit<
  OpenFile,
  'id' | 'isDirty' | 'mirroredFromRuntimeSession'
>

/** A panel that left the dock (closed, or let go to make room), and where it sat. */
export type ClosedResearchPanel = {
  kind: ResearchPanelKind
  target: string | null
  columnId: string
  index: number
  /** An Editor panel's file, which closed with it; without one the panel cannot come back. */
  file?: ClosedResearchEditorFile
}

const MAX_CLOSED = 10

type ClosedResearchPanelsState = {
  /** Each project's closed panels, newest first. Kept for this window's session only. */
  byProject: Record<string, ClosedResearchPanel[]>
}

export const useClosedResearchPanels = create<ClosedResearchPanelsState>(() => ({
  byProject: {}
}))

export function editorFileSnapshot(file: OpenFile): ClosedResearchEditorFile {
  const { id: _id, isDirty: _isDirty, mirroredFromRuntimeSession: _mirrored, ...rest } = file
  return rest
}

/**
 * The panels `before` had and `after` lost, in dock order (column by column, left to right), so
 * reopening them newest first puts each back at its own index.
 */
export function closedResearchPanelsBetween(
  before: ResearchPanelDockLayout,
  after: ResearchPanelDockLayout,
  fileOf: (panel: ResearchPanel) => ClosedResearchEditorFile | undefined
): ClosedResearchPanel[] {
  const closed: ClosedResearchPanel[] = []
  for (const column of before.columns) {
    column.panelIds.forEach((id, index) => {
      const panel = before.panels[id]
      if (!panel || id in after.panels) {
        return
      }
      if (panel.kind !== 'editor') {
        closed.push({ kind: panel.kind, target: panel.target, columnId: column.id, index })
        return
      }
      const file = fileOf(panel)
      if (file) {
        closed.push({ kind: 'editor', target: panel.target, columnId: column.id, index, file })
      }
    })
  }
  return closed
}

export function rememberClosedResearchPanels(
  projectKey: string,
  closed: readonly ClosedResearchPanel[]
): void {
  if (closed.length === 0) {
    return
  }
  useClosedResearchPanels.setState((state) => ({
    byProject: {
      ...state.byProject,
      [projectKey]: [...closed, ...(state.byProject[projectKey] ?? [])].slice(0, MAX_CLOSED)
    }
  }))
}

export function closedResearchPanels(projectKey: string | null): readonly ClosedResearchPanel[] {
  return projectKey ? (useClosedResearchPanels.getState().byProject[projectKey] ?? []) : []
}

/** Drops the first `count` entries, the ones just reopened or found open already. */
export function forgetClosedResearchPanels(projectKey: string, count: number): void {
  useClosedResearchPanels.setState((state) => ({
    byProject: {
      ...state.byProject,
      [projectKey]: (state.byProject[projectKey] ?? []).slice(count)
    }
  }))
}
