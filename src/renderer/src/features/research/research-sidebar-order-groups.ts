import type { ResearchProjectItem } from './research-sidebar-order'
import type { ResearchTreeRow } from './research-sidebar-tree-types'

/** What a row stands for when it is moved: a project, or one of the rows under every project. */
export type ResearchOrderSubject =
  | { kind: 'project'; key: string; name: string }
  | { kind: 'item'; item: ResearchProjectItem; projectKey: string }

/** A row that can be moved, with the rows under it, which move with it. */
export type ResearchOrderUnit = {
  rowId: string
  /** The row and everything folded open under it, top to bottom. */
  rowIds: string[]
  subject: ResearchOrderSubject
}

/**
 * Rows that swap places with each other: all the projects, or one project's Chats, Experiments
 * and spaces. A row never leaves its group, so a project cannot land inside a project and a space
 * stays among the spaces.
 */
export type ResearchOrderGroup = { id: string; units: ResearchOrderUnit[] }

export type ResearchOrderPlace = {
  group: ResearchOrderGroup
  unit: ResearchOrderUnit
  /** From 0, among the group's units. */
  index: number
  count: number
}

export const RESEARCH_PROJECTS_GROUP_ID = 'projects'

export function researchOrderSubject(row: ResearchTreeRow): ResearchOrderSubject | null {
  switch (row.kind) {
    case 'project':
      return { kind: 'project', key: row.project.key, name: row.project.name }
    case 'chats':
      return { kind: 'item', item: 'chat', projectKey: row.project.key }
    case 'experiments':
      return { kind: 'item', item: 'experiments', projectKey: row.project.key }
    case 'space':
      return { kind: 'item', item: row.space, projectKey: row.project.key }
    default:
      return null
  }
}

/** The groups on screen, each with its units in order, found from the rows alone. */
export function researchTreeOrderGroups(rows: readonly ResearchTreeRow[]): ResearchOrderGroup[] {
  const groups = new Map<string, ResearchOrderGroup>()
  rows.forEach((row, start) => {
    const subject = researchOrderSubject(row)
    if (!subject) {
      return
    }
    let end = start + 1
    while (end < rows.length && rows[end].level > row.level) {
      end += 1
    }
    const id =
      subject.kind === 'project' ? RESEARCH_PROJECTS_GROUP_ID : `items:${subject.projectKey}`
    const group = groups.get(id) ?? { id, units: [] }
    group.units.push({
      rowId: row.id,
      rowIds: rows.slice(start, end).map((entry) => entry.id),
      subject
    })
    groups.set(id, group)
  })
  return [...groups.values()]
}

/** Where a row sits among the rows it can swap with; null for a row that cannot be moved. */
export function researchOrderPlace(
  groups: readonly ResearchOrderGroup[],
  rowId: string
): ResearchOrderPlace | null {
  for (const group of groups) {
    const index = group.units.findIndex((unit) => unit.rowId === rowId)
    if (index !== -1) {
      return { group, unit: group.units[index], index, count: group.units.length }
    }
  }
  return null
}
