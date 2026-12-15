import { RESEARCH_SPACES, type ResearchSpace } from './research-sidebar-tree-types'

/** What a project's tree lists besides its own header: Chats, Experiments and the spaces. */
export type ResearchProjectItem = 'chat' | 'experiments' | ResearchSpace

/** The order a person starts with, and what "Reset order" returns to. */
export const RESEARCH_PROJECT_ITEMS: readonly ResearchProjectItem[] = [
  'chat',
  'experiments',
  ...RESEARCH_SPACES
]

/**
 * What the person arranged: the projects, and the rows under every project. One order for all
 * projects, so ⌘3 opens the same page wherever the person is; a project keeps no order of its own.
 */
export type ResearchSidebarOrder = {
  /** Project keys, top to bottom. A project not listed sits after the listed ones. */
  projects: readonly string[]
  /** Every item, including hidden ones, which keep their slot for when they come back. */
  items: readonly ResearchProjectItem[]
  /** Spaces left out of the sidebar. Chats and Experiments are never hidden. */
  hidden: readonly ResearchSpace[]
}

export const DEFAULT_RESEARCH_SIDEBAR_ORDER: ResearchSidebarOrder = {
  projects: [],
  items: RESEARCH_PROJECT_ITEMS,
  hidden: []
}

export type ResearchOrderMove = 'up' | 'down' | 'top'

const MAX_SAVED_PROJECTS = 200
const MAX_KEY_LENGTH = 600

export function isResearchSpace(item: ResearchProjectItem): item is ResearchSpace {
  return RESEARCH_SPACES.some((space) => space === item)
}

function isProjectItem(value: unknown): value is ResearchProjectItem {
  return RESEARCH_PROJECT_ITEMS.some((item) => item === value)
}

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)]
}

/** A saved order, repaired: unknown or repeated entries dropped, missing items put back last. */
export function parseResearchSidebarOrder(value: unknown): ResearchSidebarOrder {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return DEFAULT_RESEARCH_SIDEBAR_ORDER
  }
  const savedProjects: unknown = Reflect.get(value, 'projects')
  const projects = Array.isArray(savedProjects)
    ? unique(
        savedProjects.filter(
          (key): key is string =>
            typeof key === 'string' && key.length > 0 && key.length <= MAX_KEY_LENGTH
        )
      ).slice(0, MAX_SAVED_PROJECTS)
    : []
  const itemsValue: unknown = Reflect.get(value, 'items')
  const savedItems = Array.isArray(itemsValue) ? unique(itemsValue.filter(isProjectItem)) : []
  const items = [
    ...savedItems,
    ...RESEARCH_PROJECT_ITEMS.filter((item) => !savedItems.includes(item))
  ]
  const hiddenValue: unknown = Reflect.get(value, 'hidden')
  const hidden = Array.isArray(hiddenValue)
    ? unique(hiddenValue.filter(isProjectItem).filter(isResearchSpace))
    : []
  return { projects, items, hidden }
}

/** The items the sidebar shows, in order: what ⌘1, ⌘2 … count. */
export function visibleResearchItems(order: ResearchSidebarOrder): ResearchProjectItem[] {
  return order.items.filter((item) => !isResearchSpace(item) || !order.hidden.includes(item))
}

/** The hidden spaces, in the order they would come back in. */
export function hiddenResearchSpaces(order: ResearchSidebarOrder): ResearchSpace[] {
  return order.items.filter(isResearchSpace).filter((space) => order.hidden.includes(space))
}

export function isDefaultResearchOrder(order: ResearchSidebarOrder): boolean {
  return (
    order.projects.length === 0 &&
    order.items.every((item, index) => item === RESEARCH_PROJECT_ITEMS[index])
  )
}

/**
 * The projects in the person's order. A project the person never placed (a new one) goes after
 * the placed ones, in the order it came in; a saved key with no project is skipped.
 */
export function applyResearchProjectOrder<T extends { key: string }>(
  projects: readonly T[],
  saved: readonly string[]
): T[] {
  if (saved.length === 0) {
    return [...projects]
  }
  const rank = new Map(saved.map((key, index) => [key, index] as const))
  const placed = projects
    .filter((project) => rank.has(project.key))
    .sort((left, right) => (rank.get(left.key) ?? 0) - (rank.get(right.key) ?? 0))
  return [...placed, ...projects.filter((project) => !rank.has(project.key))]
}

/** Where `move` takes the entry at `from` in a list of `size`, or null when it stays put. */
function movedIndex(from: number, size: number, move: ResearchOrderMove): number | null {
  const to = move === 'up' ? from - 1 : move === 'down' ? from + 1 : 0
  return to < 0 || to >= size || to === from ? null : to
}

/** `list` with the entry at `from` taken out and put where `insertAt` (a gap, 0…size) says. */
export function reorderList<T>(list: readonly T[], from: number, insertAt: number): T[] {
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(insertAt > from ? insertAt - 1 : insertAt, 0, moved)
  return next
}

/** The place an entry ends up at after a drop on gap `insertAt`; null when nothing changes. */
function landedIndex(from: number, insertAt: number, size: number): number | null {
  const to = insertAt > from ? insertAt - 1 : insertAt
  return to === from || insertAt < 0 || insertAt > size ? null : to
}

export type ResearchOrderChange = {
  order: ResearchSidebarOrder
  /** Where the moved entry sits now, from 1, and among how many. */
  position: number
  count: number
}

function projectKeys<T extends { key: string }>(
  projects: readonly T[],
  order: ResearchSidebarOrder
): string[] {
  return applyResearchProjectOrder(projects, order.projects).map((project) => project.key)
}

/** Moves a project up, down or to the top of the projects on screen. Null when it cannot move. */
export function moveResearchProject(
  order: ResearchSidebarOrder,
  live: readonly { key: string }[],
  key: string,
  move: ResearchOrderMove
): ResearchOrderChange | null {
  const keys = projectKeys(live, order)
  const from = keys.indexOf(key)
  const to = from === -1 ? null : movedIndex(from, keys.length, move)
  if (to === null) {
    return null
  }
  // Why the whole list is saved: it also settles where new projects sit, and drops removed ones.
  const next = reorderList(keys, from, to > from ? to + 1 : to)
  return { order: { ...order, projects: next }, position: to + 1, count: keys.length }
}

/** A project dropped on gap `insertAt` (0 is above the first project). */
export function moveResearchProjectTo(
  order: ResearchSidebarOrder,
  live: readonly { key: string }[],
  key: string,
  insertAt: number
): ResearchOrderChange | null {
  const keys = projectKeys(live, order)
  const from = keys.indexOf(key)
  const to = from === -1 ? null : landedIndex(from, insertAt, keys.length)
  if (to === null) {
    return null
  }
  return {
    order: { ...order, projects: reorderList(keys, from, insertAt) },
    position: to + 1,
    count: keys.length
  }
}

/** The full item list with the visible ones put in `visible`'s order; hidden ones keep their slot. */
function withVisibleOrder(
  order: ResearchSidebarOrder,
  visible: readonly ResearchProjectItem[]
): ResearchProjectItem[] {
  const queue = [...visible]
  const shown = new Set(visible)
  return order.items.map((item) => (shown.has(item) ? (queue.shift() ?? item) : item))
}

/** Moves a row of the project up, down or to the top of the rows that show. */
export function moveResearchItem(
  order: ResearchSidebarOrder,
  item: ResearchProjectItem,
  move: ResearchOrderMove
): ResearchOrderChange | null {
  const visible = visibleResearchItems(order)
  const from = visible.indexOf(item)
  const to = from === -1 ? null : movedIndex(from, visible.length, move)
  if (to === null) {
    return null
  }
  const next = reorderList(visible, from, to > from ? to + 1 : to)
  return {
    order: { ...order, items: withVisibleOrder(order, next) },
    position: to + 1,
    count: visible.length
  }
}

/** A row dropped on gap `insertAt` of the rows that show (0 is above the first). */
export function moveResearchItemTo(
  order: ResearchSidebarOrder,
  item: ResearchProjectItem,
  insertAt: number
): ResearchOrderChange | null {
  const visible = visibleResearchItems(order)
  const from = visible.indexOf(item)
  const to = from === -1 ? null : landedIndex(from, insertAt, visible.length)
  if (to === null) {
    return null
  }
  return {
    order: { ...order, items: withVisibleOrder(order, reorderList(visible, from, insertAt)) },
    position: to + 1,
    count: visible.length
  }
}

/** Leaves a space out of the sidebar. It keeps its slot, so showing it again puts it back. */
export function hideResearchSpace(
  order: ResearchSidebarOrder,
  space: ResearchSpace
): ResearchSidebarOrder {
  return order.hidden.includes(space) ? order : { ...order, hidden: [...order.hidden, space] }
}

export function showResearchSpace(
  order: ResearchSidebarOrder,
  space: ResearchSpace
): ResearchSidebarOrder {
  return order.hidden.includes(space)
    ? { ...order, hidden: order.hidden.filter((entry) => entry !== space) }
    : order
}

/** The default order. What was hidden stays hidden: that is a separate choice. */
export function resetResearchSidebarOrder(order: ResearchSidebarOrder): ResearchSidebarOrder {
  return { ...DEFAULT_RESEARCH_SIDEBAR_ORDER, hidden: order.hidden }
}
