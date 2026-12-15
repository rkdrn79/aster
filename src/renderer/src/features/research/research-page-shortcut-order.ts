import { formatPrimaryShortcutLabel } from '@/hooks/useShortcutLabel'
import type { KeybindingOverrides } from '../../../../shared/keybindings'
import {
  DEFAULT_RESEARCH_SIDEBAR_ORDER,
  RESEARCH_PROJECT_ITEMS,
  visibleResearchItems,
  type ResearchProjectItem,
  type ResearchSidebarOrder
} from './research-sidebar-order'

/** What a number key opens inside a project: one of the rows its tree lists. */
export type ResearchPageShortcut = ResearchProjectItem

/** The numbers as a person starts with them: Chat first, Terminal last. */
export const RESEARCH_PAGE_SHORTCUTS: readonly ResearchPageShortcut[] = RESEARCH_PROJECT_ITEMS

/**
 * ⌘1 to ⌘7, one per row the tree shows, in the order it shows them: after a row is moved or a
 * space hidden the numbers follow, so 8 and 9 do nothing and a hidden space has no number.
 */
export function researchPageShortcutTarget(
  index: number,
  order: ResearchSidebarOrder = DEFAULT_RESEARCH_SIDEBAR_ORDER
): ResearchPageShortcut | null {
  return visibleResearchItems(order)[index] ?? null
}

/**
 * The chord that opens a page, written the way Settings writes it: the person's own modifier
 * with the page's digit. Null when the digit shortcut is switched off, or the page is hidden.
 */
export function researchPageShortcutKeys(
  target: ResearchPageShortcut,
  overrides?: KeybindingOverrides,
  order: ResearchSidebarOrder = DEFAULT_RESEARCH_SIDEBAR_ORDER
): string | null {
  const digit = visibleResearchItems(order).indexOf(target) + 1
  const chord = formatPrimaryShortcutLabel('workspace.selectByIndex', overrides)
  return digit > 0 && /[1-9]$/.test(chord) ? chord.replace(/[1-9]$/, String(digit)) : null
}
