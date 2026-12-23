import { askBeforeClosingResearchEditorPanel } from './research-editor-panel-close'
import type { ResearchPanelDockLayout } from './research-panel-dock-layout'
import {
  closeOtherResearchPanelsInLayout,
  closeResearchPanelsInLayout,
  closeResearchPanelsToTheRightInLayout
} from './research-panel-dock-layout-edit'
import { holdResearchEditorFileWhileAsking } from './research-panel-dock-editor-files'
import {
  researchPanelDockProjectKey,
  updateResearchPanelDock,
  useResearchPanelDock,
  type ResearchPanelDockOptions
} from './research-panel-dock-store'

/**
 * Closes several tabs in one change. An Editor panel whose file has unsaved edits stays and asks
 * first, as closing it alone does, and closes once the file is saved or discarded.
 */
function closeResearchPanelsAskingFirst(
  projectKey: string | null,
  change: (layout: ResearchPanelDockLayout, keep: ReadonlySet<string>) => ResearchPanelDockLayout
): void {
  const { layouts } = useResearchPanelDock.getState()
  const current = projectKey ? layouts[projectKey] : undefined
  if (!projectKey || !current) {
    return
  }
  const projected = change(current, new Set())
  const after = { ...layouts, [projectKey]: projected }
  const byFile = new Map<string, string[]>()
  for (const panel of Object.values(current.panels)) {
    if (!(panel.id in projected.panels) && panel.kind === 'editor' && panel.target) {
      byFile.set(panel.target, [...(byFile.get(panel.target) ?? []), panel.id])
    }
  }
  const keep = new Set<string>()
  for (const ids of byFile.values()) {
    // Why one ask per file: the save prompt answers for the file, so every panel on it waits.
    const close = (): void =>
      updateResearchPanelDock(projectKey, (layout) => closeResearchPanelsInLayout(layout, ids))
    if (askBeforeClosingResearchEditorPanel(current.panels[ids[0]], after, close)) {
      ids.forEach((id) => {
        keep.add(id)
        holdResearchEditorFileWhileAsking(current.panels[id])
      })
    }
  }
  updateResearchPanelDock(projectKey, (layout) => change(layout, keep))
}

export function closeOtherResearchPanels(id: string, options?: ResearchPanelDockOptions): void {
  closeResearchPanelsAskingFirst(researchPanelDockProjectKey(options), (layout, keep) =>
    closeOtherResearchPanelsInLayout(layout, id, keep)
  )
}

export function closeResearchPanelsToTheRight(
  id: string,
  options?: ResearchPanelDockOptions
): void {
  closeResearchPanelsAskingFirst(researchPanelDockProjectKey(options), (layout, keep) =>
    closeResearchPanelsToTheRightInLayout(layout, id, keep)
  )
}
