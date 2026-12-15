import type { CmdJQuickAction } from './quick-actions'
import type { QuickActionPaletteItem } from '../worktree-jump-palette-model'

export type ResearchEmptyQueryItems = {
  projects: QuickActionPaletteItem[]
  pages: QuickActionPaletteItem[]
  /** Whose pages: the open project's, or the home screen's own (Home, Deadlines, Compute). */
  pagesOf: 'project' | 'home'
}

function asItem(action: CmdJQuickAction, order: number): QuickActionPaletteItem {
  return {
    id: `quick-action:${action.id}`,
    type: 'quick-action',
    result: { ...action, order, qualityClass: 'exact-intent' }
  }
}

/**
 * What the Research layout's palette lists before anything is typed: the projects, then the pages
 * of the one that is open. Null in the Code layout, which keeps its recent workspaces.
 */
export function buildResearchEmptyQueryItems(
  actions: readonly CmdJQuickAction[]
): ResearchEmptyQueryItems | null {
  if (actions.length === 0) {
    return null
  }
  const items = actions.map((action, index) => ({ action, item: asItem(action, index) }))
  return {
    projects: items
      .filter(({ action }) => action.listKind === 'research-project')
      .map(({ item }) => item),
    pages: items
      .filter(({ action }) => action.listKind === 'research-page')
      .map(({ item }) => item),
    pagesOf: actions.some((action) => action.id === 'research:hub') ? 'project' : 'home'
  }
}
