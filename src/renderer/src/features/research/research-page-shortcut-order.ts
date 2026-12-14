import { formatPrimaryShortcutLabel } from '@/hooks/useShortcutLabel'
import type { KeybindingOverrides } from '../../../../shared/keybindings'
import { RESEARCH_SPACES, type ResearchSpace } from './research-sidebar-tree-types'

/** What a number key opens inside a project: the tree's own order, Chat first, Workbench last. */
export type ResearchPageShortcut = 'chat' | 'experiments' | ResearchSpace

export const RESEARCH_PAGE_SHORTCUTS: readonly ResearchPageShortcut[] = [
  'chat',
  'experiments',
  ...RESEARCH_SPACES
]

/** ⌘1 to ⌘7, one per row: a project's tree shows these seven, so 8 and 9 do nothing there. */
export function researchPageShortcutTarget(index: number): ResearchPageShortcut | null {
  return RESEARCH_PAGE_SHORTCUTS[index] ?? null
}

/**
 * The chord that opens a page, written the way Settings writes it: the person's own modifier
 * with the page's digit. Null when the digit shortcut is switched off.
 */
export function researchPageShortcutKeys(
  target: ResearchPageShortcut,
  overrides?: KeybindingOverrides
): string | null {
  const digit = RESEARCH_PAGE_SHORTCUTS.indexOf(target) + 1
  const chord = formatPrimaryShortcutLabel('workspace.selectByIndex', overrides)
  return digit > 0 && /[1-9]$/.test(chord) ? chord.replace(/[1-9]$/, String(digit)) : null
}
