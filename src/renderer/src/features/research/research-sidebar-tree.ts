import type { ResearchHomeProject } from './research-home-projects'
import { DEFAULT_RESEARCH_SIDEBAR_ORDER, visibleResearchItems } from './research-sidebar-order'
import { researchSidebarTreeOpen } from './research-sidebar-tree-state'
import {
  chatsTreeId,
  closedChatTreeId,
  closedChatsTreeId,
  computeTreeId,
  conversationTreeId,
  homeTreeId,
  moreTreeId,
  planningTreeId,
  projectTreeId,
  spaceTreeId
} from './research-sidebar-tree-ids'
import { pushExperimentRows } from './research-sidebar-tree-experiments'
import { pushTerminalRows } from './research-sidebar-tree-terminal'
import {
  LEAF,
  RESEARCH_TREE_ROWS_SHOWN,
  type PendingRow,
  type ResearchSpace,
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

  function pushChatRows(
    project: ResearchHomeProject,
    level: number,
    parentId: string | null
  ): void {
    const chatsId = chatsTreeId(project.key)
    const conversations = source.conversations(project)
    const closed = source.closedChats?.(project) ?? []
    // Why chats start open and Experiments folded: the chat is the main surface. A new chat
    // comes from the row's "+", so a project with no chats, open or closed, has nothing to unfold.
    const chatsExpandable = conversations.length > 0 || closed.length > 0
    const chatsOpen = chatsExpandable && open(chatsId, true)
    rows.push({
      id: chatsId,
      kind: 'chats',
      project,
      count: conversations.length,
      level,
      parentId,
      expandable: chatsExpandable,
      expanded: chatsOpen
    })
    if (!chatsOpen) {
      return
    }
    pushLimited(chatsId, conversations, project, level + 1, (conversation) => ({
      id: conversationTreeId(project.key, conversation.tab.id),
      kind: 'conversation',
      project,
      conversation,
      level: level + 1,
      parentId: chatsId,
      ...leaf
    }))
    if (closed.length === 0) {
      return
    }
    // Why folded: closed chats are history, kept one quiet row away.
    const closedId = closedChatsTreeId(project.key)
    const closedOpen = open(closedId, false)
    rows.push({
      id: closedId,
      kind: 'chats-closed',
      project,
      count: closed.length,
      level: level + 1,
      parentId: chatsId,
      expandable: true,
      expanded: closedOpen
    })
    if (closedOpen) {
      pushLimited(closedId, closed, project, level + 2, (chat) => ({
        id: closedChatTreeId(project.key, chat.sessionId),
        kind: 'closed-chat',
        project,
        chat,
        level: level + 2,
        parentId: closedId,
        ...leaf
      }))
    }
  }

  function pushSpaceRows(
    project: ResearchHomeProject,
    space: ResearchSpace,
    level: number,
    parentId: string | null
  ): void {
    const spaceId = spaceTreeId(project.key, space)
    const lists = space === 'terminal' && source.terminal !== undefined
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
    if (spaceOpen && source.terminal) {
      pushTerminalRows(builder, project, source.terminal(project), spaceId, level + 1)
    }
  }

  /** A project's rows in the person's order: Chats, Experiments and the spaces they kept. */
  function pushProjectChildren(
    project: ResearchHomeProject,
    level: number,
    parentId: string | null
  ): void {
    for (const item of visibleResearchItems(source.order ?? DEFAULT_RESEARCH_SIDEBAR_ORDER)) {
      if (item === 'chat') {
        pushChatRows(project, level, parentId)
      } else if (item === 'experiments') {
        pushExperimentRows(builder, project, level, parentId)
      } else {
        pushSpaceRows(project, item, level, parentId)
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
