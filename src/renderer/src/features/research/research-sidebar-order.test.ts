import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RESEARCH_SIDEBAR_ORDER,
  RESEARCH_PROJECT_ITEMS,
  applyResearchProjectOrder,
  hiddenResearchSpaces,
  hideResearchSpace,
  isDefaultResearchOrder,
  moveResearchItem,
  moveResearchItemTo,
  moveResearchProject,
  moveResearchProjectTo,
  parseResearchSidebarOrder,
  reorderList,
  resetResearchSidebarOrder,
  showResearchSpace,
  visibleResearchItems,
  type ResearchSidebarOrder
} from './research-sidebar-order'

const live = ['a', 'b', 'c', 'd'].map((key) => ({ key }))
const order = (patch: Partial<ResearchSidebarOrder> = {}): ResearchSidebarOrder => ({
  ...DEFAULT_RESEARCH_SIDEBAR_ORDER,
  ...patch
})

describe('research sidebar order: projects', () => {
  it('keeps the incoming order until the person places a project', () => {
    expect(applyResearchProjectOrder(live, []).map((entry) => entry.key)).toEqual([
      'a',
      'b',
      'c',
      'd'
    ])
  })

  it('puts placed projects first, new ones last in their own order, and skips the gone', () => {
    const projects = ['a', 'b', 'c', 'd', 'e'].map((key) => ({ key }))
    expect(applyResearchProjectOrder(projects, ['d', 'gone', 'b']).map((p) => p.key)).toEqual([
      'd',
      'b',
      'a',
      'c',
      'e'
    ])
  })

  it('moves a project up, down and to the top, and stays put at the ends', () => {
    const keys = (change: ReturnType<typeof moveResearchProject>) => change?.order.projects
    expect(keys(moveResearchProject(order(), live, 'c', 'up'))).toEqual(['a', 'c', 'b', 'd'])
    expect(keys(moveResearchProject(order(), live, 'b', 'down'))).toEqual(['a', 'c', 'b', 'd'])
    expect(keys(moveResearchProject(order(), live, 'd', 'top'))).toEqual(['d', 'a', 'b', 'c'])
    expect(moveResearchProject(order(), live, 'a', 'up')).toBeNull()
    expect(moveResearchProject(order(), live, 'a', 'top')).toBeNull()
    expect(moveResearchProject(order(), live, 'd', 'down')).toBeNull()
    expect(moveResearchProject(order(), live, 'zzz', 'up')).toBeNull()
  })

  it('says where the project landed', () => {
    const change = moveResearchProject(order(), live, 'c', 'top')
    expect(change).toMatchObject({ position: 1, count: 4 })
    expect(moveResearchProject(order(), live, 'a', 'down')).toMatchObject({ position: 2, count: 4 })
  })

  it('moves from the order already saved, not the incoming one', () => {
    const saved = order({ projects: ['d', 'c', 'b', 'a'] })
    expect(moveResearchProject(saved, live, 'b', 'up')?.order.projects).toEqual([
      'd',
      'b',
      'c',
      'a'
    ])
  })

  it('saves new projects after the placed ones and drops removed ones when something moves', () => {
    const saved = order({ projects: ['gone', 'c', 'a'] })
    // live is a, b, c, d: the saved order reads c, a, b, d.
    const change = moveResearchProject(saved, live, 'd', 'up')
    expect(change?.order.projects).toEqual(['c', 'a', 'd', 'b'])
    expect(change?.order.projects).not.toContain('gone')
  })

  it('drops a project on a gap, and ignores a drop that changes nothing', () => {
    expect(moveResearchProjectTo(order(), live, 'a', 3)?.order.projects).toEqual([
      'b',
      'c',
      'a',
      'd'
    ])
    expect(moveResearchProjectTo(order(), live, 'd', 0)?.order.projects).toEqual([
      'd',
      'a',
      'b',
      'c'
    ])
    expect(moveResearchProjectTo(order(), live, 'b', 4)?.order.projects).toEqual([
      'a',
      'c',
      'd',
      'b'
    ])
    expect(moveResearchProjectTo(order(), live, 'b', 1)).toBeNull()
    expect(moveResearchProjectTo(order(), live, 'b', 2)).toBeNull()
    expect(moveResearchProjectTo(order(), live, 'b', 9)).toBeNull()
    expect(moveResearchProjectTo(order(), live, 'b', -1)).toBeNull()
    expect(moveResearchProjectTo(order(), live, 'b', 4)).toMatchObject({ position: 4, count: 4 })
  })
})

describe('research sidebar order: rows under a project', () => {
  it('starts as Chats, Experiments, Writing, Figures, Rebuttal, Library; Terminal is gone', () => {
    expect(visibleResearchItems(DEFAULT_RESEARCH_SIDEBAR_ORDER)).toEqual([
      'chat',
      'experiments',
      'writing',
      'figures',
      'rebuttal',
      'library'
    ])
    expect(isDefaultResearchOrder(DEFAULT_RESEARCH_SIDEBAR_ORDER)).toBe(true)
  })

  it('moves a row up, down and to the top', () => {
    const items = (change: ReturnType<typeof moveResearchItem>) => change?.order.items
    expect(items(moveResearchItem(order(), 'library', 'up'))).toEqual([
      'chat',
      'experiments',
      'writing',
      'figures',
      'library',
      'rebuttal'
    ])
    expect(items(moveResearchItem(order(), 'chat', 'down'))?.slice(0, 2)).toEqual([
      'experiments',
      'chat'
    ])
    expect(items(moveResearchItem(order(), 'library', 'top'))?.[0]).toBe('library')
    expect(moveResearchItem(order(), 'chat', 'up')).toBeNull()
    expect(moveResearchItem(order(), 'chat', 'top')).toBeNull()
    expect(moveResearchItem(order(), 'library', 'down')).toBeNull()
  })

  it('skips hidden spaces when it moves, and leaves them in their slot', () => {
    const hidden = order({ hidden: ['figures'] })
    expect(visibleResearchItems(hidden)).not.toContain('figures')
    // Rebuttal moves up past the hidden Figures, to swap with Writing.
    const change = moveResearchItem(hidden, 'rebuttal', 'up')
    expect(visibleResearchItems(change!.order)).toEqual([
      'chat',
      'experiments',
      'rebuttal',
      'writing',
      'library'
    ])
    expect(change).toMatchObject({ position: 3, count: 5 })
    // Figures kept a slot among the others, so showing it again puts it somewhere sensible.
    expect(change!.order.items).toHaveLength(6)
    expect(change!.order.hidden).toEqual(['figures'])
  })

  it('drops a row on a gap of the rows that show', () => {
    expect(moveResearchItemTo(order(), 'library', 2)?.order.items).toEqual([
      'chat',
      'experiments',
      'library',
      'writing',
      'figures',
      'rebuttal'
    ])
    expect(moveResearchItemTo(order(), 'chat', 6)?.order.items.at(-1)).toBe('chat')
    expect(moveResearchItemTo(order(), 'chat', 1)).toBeNull()
    expect(moveResearchItemTo(order(), 'writing', 3)).toBeNull()
    const hidden = order({ hidden: ['writing'] })
    expect(visibleResearchItems(moveResearchItemTo(hidden, 'library', 2)!.order)).toEqual([
      'chat',
      'experiments',
      'library',
      'figures',
      'rebuttal'
    ])
  })

  it('never hides Chats or Experiments', () => {
    expect(
      parseResearchSidebarOrder({ hidden: ['chat', 'experiments', 'writing'] }).hidden
    ).toEqual(['writing'])
  })

  it('hides and shows a space, and lists what is hidden in slot order', () => {
    const hidden = hideResearchSpace(hideResearchSpace(order(), 'library'), 'writing')
    expect(hiddenResearchSpaces(hidden)).toEqual(['writing', 'library'])
    expect(hideResearchSpace(hidden, 'writing')).toBe(hidden)
    const back = showResearchSpace(hidden, 'writing')
    expect(visibleResearchItems(back)).toContain('writing')
    expect(showResearchSpace(back, 'writing')).toBe(back)
  })

  it('puts a space back where it was after it was hidden', () => {
    const moved = moveResearchItem(order(), 'library', 'top')!.order
    const there = showResearchSpace(hideResearchSpace(moved, 'library'), 'library')
    expect(visibleResearchItems(there)[0]).toBe('library')
  })

  it('resets the order but keeps what was hidden', () => {
    const arranged = order({
      projects: ['b', 'a'],
      items: ['library', ...RESEARCH_PROJECT_ITEMS.filter((item) => item !== 'library')],
      hidden: ['rebuttal']
    })
    const reset = resetResearchSidebarOrder(arranged)
    expect(reset.projects).toEqual([])
    expect(reset.items).toEqual(RESEARCH_PROJECT_ITEMS)
    expect(reset.hidden).toEqual(['rebuttal'])
    expect(isDefaultResearchOrder(reset)).toBe(true)
    expect(isDefaultResearchOrder(arranged)).toBe(false)
  })
})

describe('research sidebar order: saved data', () => {
  it('reads nothing as the default', () => {
    expect(parseResearchSidebarOrder(undefined)).toEqual(DEFAULT_RESEARCH_SIDEBAR_ORDER)
    expect(parseResearchSidebarOrder('x')).toEqual(DEFAULT_RESEARCH_SIDEBAR_ORDER)
    expect(parseResearchSidebarOrder([1])).toEqual(DEFAULT_RESEARCH_SIDEBAR_ORDER)
  })

  it('repairs a damaged record: unknown and repeated entries out, missing items back last', () => {
    const parsed = parseResearchSidebarOrder({
      projects: ['b', 7, 'b', '', 'a'],
      items: ['library', 'bogus', 'library', 'chat'],
      hidden: ['rebuttal', 'rebuttal', 'nope']
    })
    expect(parsed.projects).toEqual(['b', 'a'])
    expect(parsed.items).toEqual([
      'library',
      'chat',
      'experiments',
      'writing',
      'figures',
      'rebuttal'
    ])
    expect(parsed.hidden).toEqual(['rebuttal'])
  })

  it('drops the Terminal space a 1.4.2 order or hidden list still names, keeping the rest', () => {
    const parsed = parseResearchSidebarOrder({
      projects: ['a'],
      items: ['terminal', 'library', 'chat', 'experiments', 'writing', 'figures', 'rebuttal'],
      hidden: ['terminal', 'figures']
    })
    expect(parsed.items).toEqual([
      'library',
      'chat',
      'experiments',
      'writing',
      'figures',
      'rebuttal'
    ])
    expect(parsed.hidden).toEqual(['figures'])
    expect(visibleResearchItems(parsed)).toEqual([
      'library',
      'chat',
      'experiments',
      'writing',
      'rebuttal'
    ])
    // Only Terminal hidden: nothing is hidden any more.
    expect(parseResearchSidebarOrder({ hidden: ['terminal'] }).hidden).toEqual([])
  })

  it('keeps a long project list within a cap', () => {
    const many = Array.from({ length: 300 }, (_, index) => `p${index}`)
    expect(parseResearchSidebarOrder({ projects: many }).projects).toHaveLength(200)
  })
})

describe('reorderList', () => {
  it('moves an entry to a gap of the original list', () => {
    expect(reorderList([1, 2, 3, 4], 0, 3)).toEqual([2, 3, 1, 4])
    expect(reorderList([1, 2, 3, 4], 3, 0)).toEqual([4, 1, 2, 3])
    expect(reorderList([1, 2, 3, 4], 1, 1)).toEqual([1, 2, 3, 4])
    expect(reorderList([1, 2, 3, 4], 1, 2)).toEqual([1, 2, 3, 4])
  })
})
