import type { ResearchTreeRow } from './research-sidebar-tree'

export type ResearchTreeSection =
  | { kind: 'rows'; id: string; rows: ResearchTreeRow[] }
  | {
      kind: 'project'
      id: string
      header: Extract<ResearchTreeRow, { kind: 'project' }>
      children: ResearchTreeRow[]
    }

/**
 * The rows cut into what draws as one unit: each project with everything under it, and the rows
 * around them (Home and its neighbours, or a side's own project rows) as they are.
 */
export function researchTreeSections(rows: readonly ResearchTreeRow[]): ResearchTreeSection[] {
  const sections: ResearchTreeSection[] = []
  for (const row of rows) {
    const last = sections.at(-1)
    if (row.kind === 'project') {
      sections.push({ kind: 'project', id: row.id, header: row, children: [] })
    } else if (last?.kind === 'project' && row.level > 1) {
      last.children.push(row)
    } else if (last?.kind === 'rows') {
      last.rows.push(row)
    } else {
      sections.push({ kind: 'rows', id: `rows:${row.id}`, rows: [row] })
    }
  }
  return sections
}
