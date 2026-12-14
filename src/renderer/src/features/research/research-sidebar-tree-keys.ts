import { projectTreeId, type ResearchTreeRow } from './research-sidebar-tree'

export type ResearchTreeKeyAction =
  | { kind: 'focus'; id: string }
  | { kind: 'open'; id: string; open: boolean }
  | { kind: 'activate'; id: string }

/**
 * What a key does on the focused row: Up and Down walk the rows, Left folds (or goes to the
 * parent), Right opens (or goes to the first child), Enter and Space open the row's target.
 */
export function researchTreeKeyAction(
  rows: readonly ResearchTreeRow[],
  focusedId: string | null,
  key: string
): ResearchTreeKeyAction | null {
  if (rows.length === 0) {
    return null
  }
  const index = rows.findIndex((row) => row.id === focusedId)
  const row = index === -1 ? null : rows[index]
  switch (key) {
    case 'ArrowDown':
      return { kind: 'focus', id: rows[Math.min(rows.length - 1, index + 1)].id }
    case 'ArrowUp':
      return { kind: 'focus', id: rows[Math.max(0, index - 1)].id }
    case 'Home':
      return { kind: 'focus', id: rows[0].id }
    case 'End':
      return { kind: 'focus', id: (rows.at(-1) ?? rows[0]).id }
    case 'ArrowRight': {
      if (!row?.expandable) {
        return null
      }
      if (!row.expanded) {
        return { kind: 'open', id: row.id, open: true }
      }
      const child = rows[index + 1]
      return child?.parentId === row.id ? { kind: 'focus', id: child.id } : null
    }
    case 'ArrowLeft': {
      if (!row) {
        return null
      }
      if (row.expandable && row.expanded) {
        return { kind: 'open', id: row.id, open: false }
      }
      return row.parentId ? { kind: 'focus', id: row.parentId } : null
    }
    case 'Enter':
    case ' ':
      return row ? { kind: 'activate', id: row.id } : null
    default:
      return null
  }
}

/** The row that carries the tab stop: the one last focused, else the open project, else the top. */
export function researchTreeTabStop(
  rows: readonly ResearchTreeRow[],
  focusedId: string | null,
  activeProjectKey: string | null
): string | null {
  if (focusedId && rows.some((row) => row.id === focusedId)) {
    return focusedId
  }
  const active = activeProjectKey
    ? rows.find((row) => row.id === projectTreeId(activeProjectKey))
    : undefined
  return (active ?? rows[0])?.id ?? null
}
