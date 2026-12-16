import { useAppStore } from '@/store'
import { basename } from '@/lib/path'
import { researchPageShortcutKeys } from './research-page-shortcut-order'
import type { ResearchPanel, ResearchPanelKind } from './research-panel-dock-layout'
import { researchPanelLabel, researchPanelSidebarRow } from './research-panel-kinds'
import { useResearchSidebarTreeState } from './research-sidebar-tree-state'
import { useResearchRecords } from './research-records-store'
import { findResearchTerminal, researchTerminalLabel } from './research-terminal-launch'

/**
 * What a dock tab says: the object it shows when it names one (an Experiment, a terminal, a
 * file), else the panel's kind. Why the object: the tree row or list it came from says that name.
 */
export function useResearchPanelTabLabel(panel: ResearchPanel): string {
  const experimentName = useResearchRecords((state) =>
    panel.kind === 'experiment' && panel.target
      ? state.document?.experiments.find((experiment) => experiment.id === panel.target)?.name
      : undefined
  )
  const terminalName = useAppStore((state) => {
    if (panel.kind !== 'terminal') {
      return undefined
    }
    const found = findResearchTerminal(state, panel.target)
    return found ? researchTerminalLabel(found.tab) : undefined
  })
  const fileName = useAppStore((state) => {
    if (panel.kind !== 'editor' || !panel.target) {
      return undefined
    }
    const file = state.openFiles.find((entry) => entry.id === panel.target)
    return basename(file?.relativePath ?? file?.filePath ?? panel.target)
  })
  return experimentName ?? terminalName ?? fileName ?? researchPanelLabel(panel.kind)
}

/** True while the file an Editor panel shows has edits that are not saved yet. */
export function useResearchPanelUnsaved(panel: ResearchPanel): boolean {
  return useAppStore((state) =>
    panel.kind === 'editor' && panel.target
      ? state.openFiles.find((entry) => entry.id === panel.target)?.isDirty === true
      : false
  )
}

/**
 * A count a tab carries after its name: the Changes tab says how many files differ from the last
 * commit, so an agent's work is visible while another panel covers it. Null when there is none.
 */
export function useResearchPanelCount(panel: ResearchPanel): number | null {
  return useAppStore((state) => {
    if (panel.kind !== 'changes' || !state.activeWorktreeId) {
      return null
    }
    const count = state.gitStatusByWorktree[state.activeWorktreeId]?.length ?? 0
    return count > 0 ? count : null
  })
}

/** The number key that opens a panel's page ("⌘3"), as the sidebar numbers its rows now; null if none. */
export function useResearchPanelShortcut(kind: ResearchPanelKind): string | null {
  const keybindings = useAppStore((state) => state.keybindings)
  const order = useResearchSidebarTreeState((state) => state.order)
  const row = researchPanelSidebarRow(kind)
  return row ? researchPageShortcutKeys(row, keybindings, order) : null
}
