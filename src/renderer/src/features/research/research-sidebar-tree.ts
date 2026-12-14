import type { ResearchHomeProject } from './research-home-projects'
import { researchSidebarTreeOpen } from './research-sidebar-tree-state'
import {
  chatsTreeId,
  computeTreeId,
  conversationTreeId,
  homeTreeId,
  moreTreeId,
  newChatTreeId,
  planningTreeId,
  projectTreeId,
  spaceTreeId
} from './research-sidebar-tree-ids'
import { pushExperimentRows } from './research-sidebar-tree-experiments'
import { pushWorkbenchRows } from './research-sidebar-tree-workbench'
import {
  LEAF,
  RESEARCH_SPACES,
  RESEARCH_TREE_ROWS_SHOWN,
  type PendingRow,
  type ResearchTreeRow,
  type ResearchTreeSource,
  type TreeBuilder
} from './research-sidebar-tree-types'

export * from './research-sidebar-tree-ids'
export * from './research-sidebar-tree-types'

function placeRows(pending: readonly PendingRow[]): ResearchTreeRow[] {
  const siblings = new Map<string | null, number>()
  for (const row of pending) {
    siblings.set(row.parentId, (siblings.get(row.parentId) ?? 0) + 1)
  }
  const seen = new Map<string | null, number>()
  return pending.map((row) => {
    const position = (seen.get(row.parentId) ?? 0) + 1
    seen.set(row.parentId, position)
    return { ...row, position, siblings: siblings.get(row.parentId) ?? position }
  })
}

/**
 * Projects by name, so a row stays where the person last saw it; the Home cards order by
 * recency, which would move a row under the pointer each time it is opened.
 */
export function sortResearchTreeProjects(
  projects: readonly ResearchHomeProject[]
): ResearchHomeProject[] {
  const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  return [...projects].sort(
    (left, right) => byName.compare(left.name, right.name) || left.key.localeCompare(right.key)
  )
}

/** Every row on screen, top to bottom: what Up and Down walk and what a screen reader counts. */
export function buildResearchTreeRows(source: ResearchTreeSource): ResearchTreeRow[] {
  const rows: PendingRow[] = []
  const open = (id: string, fallback: boolean): boolean =>
    researchSidebarTreeOpen(source.overrides, id, fallback)
  const leaf = LEAF

  if (source.withHome) {
    rows.push(
      { id: homeTreeId, kind: 'home', level: 1, parentId: null, ...leaf },
      { id: planningTreeId, kind: 'planning', level: 1, parentId: null, ...leaf },
      { id: computeTreeId, kind: 'compute', level: 1, parentId: null, ...leaf }
    )
  }

  function pushLimited<T>(
    groupId: string,
    items: readonly T[],
    project: ResearchHomeProject,
    level: number,
    makeRow: (item: T) => PendingRow | PendingRow[]
  ): void {
    const moreId = moreTreeId(groupId)
    const showingAll = open(moreId, false)
    const shown = showingAll ? items : items.slice(0, RESEARCH_TREE_ROWS_SHOWN)
    for (const item of shown) {
      const made = makeRow(item)
      rows.push(...(Array.isArray(made) ? made : [made]))
    }
    if (items.length > RESEARCH_TREE_ROWS_SHOWN) {
      rows.push({
        id: moreId,
        kind: 'more',
        project,
        hidden: items.length - RESEARCH_TREE_ROWS_SHOWN,
        showingAll,
        level,
        parentId: groupId,
        ...leaf
      })
    }
  }

  const builder: TreeBuilder = { source, rows, open, pushLimited }

  function pushProjectChildren(
    project: ResearchHomeProject,
    level: number,
    parentId: string | null
  ): void {
    const chatsId = chatsTreeId(project.key)
    const conversations = source.conversations(project)
    // Why chats start open and Experiments folded: the chat is the main surface.
    const chatsOpen = open(chatsId, true)
    rows.push({
      id: chatsId,
      kind: 'chats',
      project,
      count: conversations.length,
      level,
      parentId,
      expandable: true,
      expanded: chatsOpen
    })
    if (chatsOpen) {
      rows.push({
        id: newChatTreeId(project.key),
        kind: 'new-chat',
        project,
        level: level + 1,
        parentId: chatsId,
        ...leaf
      })
      pushLimited(chatsId, conversations, project, level + 1, (conversation) => ({
        id: conversationTreeId(project.key, conversation.tab.id),
        kind: 'conversation',
        project,
        conversation,
        level: level + 1,
        parentId: chatsId,
        ...leaf
      }))
    }
    pushExperimentRows(builder, project, level, parentId)
    for (const space of RESEARCH_SPACES) {
      const spaceId = spaceTreeId(project.key, space)
      const lists = space === 'workbench' && source.workbench !== undefined
      const spaceOpen = lists && open(spaceId, false)
      rows.push({
        id: spaceId,
        kind: 'space',
        project,
        space,
        level,
        parentId,
        expandable: lists,
        expanded: spaceOpen
      })
      if (spaceOpen && source.workbench) {
        pushWorkbenchRows(builder, project, source.workbench(project), spaceId, level + 1)
      }
    }
  }

  const pinned = source.pinnedProjectKey
    ? source.projects.find((project) => project.key === source.pinnedProjectKey)
    : undefined
  if (source.pinnedProjectKey) {
    if (pinned) {
      pushProjectChildren(pinned, 1, null)
    }
    return placeRows(rows)
  }
  for (const project of source.projects) {
    const id = projectTreeId(project.key)
    const expanded = open(id, project.key === source.activeProjectKey)
    rows.push({
      id,
      kind: 'project',
      project,
      level: 1,
      parentId: null,
      expandable: true,
      expanded
    })
    if (expanded) {
      pushProjectChildren(project, 2, id)
    }
  }
  return placeRows(rows)
}
