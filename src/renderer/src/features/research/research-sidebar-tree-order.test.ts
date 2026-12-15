import { describe, expect, it } from 'vitest'
import type { ResearchHomeProject } from './research-home-projects'
import {
  DEFAULT_RESEARCH_SIDEBAR_ORDER,
  hideResearchSpace,
  moveResearchItem,
  applyResearchProjectOrder
} from './research-sidebar-order'
import {
  researchOrderDragStarted,
  researchOrderGapAt,
  researchOrderGapIsStay,
  researchOrderLineY
} from './research-sidebar-order-drag'
import { researchOrderPlace, researchTreeOrderGroups } from './research-sidebar-order-groups'
import { chat } from './research-sidebar-tree.fixtures'
import {
  buildResearchTreeRows,
  type ResearchTreeRow,
  type ResearchTreeSource
} from './research-sidebar-tree'

function project(key: string): ResearchHomeProject {
  return {
    key,
    name: key,
    badgeColor: null,
    projectGroupId: null,
    lastVisitedAt: 0,
    workspaces: [
      {
        id: `wt-${key}`,
        executionHostId: undefined,
        name: key,
        path: `/work/${key}`,
        branch: 'main',
        isMain: true,
        isFolder: false,
        repoId: key,
        lastVisitedAt: 0
      }
    ]
  }
}

function source(overrides: Partial<ResearchTreeSource> = {}): ResearchTreeSource {
  return {
    projects: [project('a'), project('b')],
    activeProjectKey: 'a',
    pinnedProjectKey: null,
    withHome: true,
    canCreateExperiments: true,
    overrides: {},
    conversations: () => [chat('c1')],
    experiments: () => [],
    ...overrides
  }
}

const ids = (rows: readonly ResearchTreeRow[]): string[] => rows.map((row) => row.id)

describe("research sidebar tree rows in the person's order", () => {
  it("lists a project's rows in the order arranged, Chats and Experiments included", () => {
    const order = moveResearchItem(DEFAULT_RESEARCH_SIDEBAR_ORDER, 'library', 'top')!.order
    const rows = buildResearchTreeRows(source({ order }))
    expect(
      ids(rows)
        .filter((id) => id.endsWith(':a') || id.includes(':a:'))
        .slice(0, 9)
    ).toEqual([
      'project:a',
      'space:a:library',
      'chats:a',
      'chat:a:c1',
      'experiments:a',
      'space:a:writing',
      'space:a:figures',
      'space:a:rebuttal',
      'space:a:terminal'
    ])
  })

  it('puts Chats below a space when the person moved it there', () => {
    let order = DEFAULT_RESEARCH_SIDEBAR_ORDER
    for (let step = 0; step < 6; step += 1) {
      order = moveResearchItem(order, 'chat', 'down')!.order
    }
    const rows = buildResearchTreeRows(source({ order, projects: [project('a')] }))
    expect(ids(rows).slice(3)).toEqual([
      'project:a',
      'experiments:a',
      'space:a:writing',
      'space:a:figures',
      'space:a:rebuttal',
      'space:a:library',
      'space:a:terminal',
      'chats:a',
      'chat:a:c1'
    ])
  })

  it('leaves out a hidden space, and numbers its siblings without it', () => {
    const order = hideResearchSpace(
      hideResearchSpace(DEFAULT_RESEARCH_SIDEBAR_ORDER, 'figures'),
      'terminal'
    )
    const rows = buildResearchTreeRows(source({ order, projects: [project('a')] }))
    expect(ids(rows)).not.toContain('space:a:figures')
    expect(ids(rows)).not.toContain('space:a:terminal')
    const children = rows.filter((row) => row.parentId === 'project:a')
    expect(children.map((row) => [row.id, row.position, row.siblings])).toEqual([
      ['chats:a', 1, 5],
      ['experiments:a', 2, 5],
      ['space:a:writing', 3, 5],
      ['space:a:rebuttal', 4, 5],
      ['space:a:library', 5, 5]
    ])
  })

  it('orders the rows of a side too, which shows its project without a project row', () => {
    const order = moveResearchItem(DEFAULT_RESEARCH_SIDEBAR_ORDER, 'terminal', 'top')!.order
    const rows = buildResearchTreeRows(source({ order, pinnedProjectKey: 'a', withHome: false }))
    expect(ids(rows).slice(0, 3)).toEqual(['space:a:terminal', 'chats:a', 'chat:a:c1'])
  })

  it('lists the projects as given, which is where their order is applied', () => {
    const projects = applyResearchProjectOrder(
      [project('a'), project('b'), project('c')],
      ['c', 'a']
    )
    const rows = buildResearchTreeRows(source({ projects, withHome: false }))
    expect(rows.filter((row) => row.kind === 'project').map((row) => row.id)).toEqual([
      'project:c',
      'project:a',
      'project:b'
    ])
  })
})

describe('research sidebar order groups', () => {
  it("finds the projects as one group and each project's rows as another", () => {
    const rows = buildResearchTreeRows(
      source({ overrides: { 'project:b': true }, conversations: () => [chat('c1')] })
    )
    const groups = researchTreeOrderGroups(rows)
    expect(groups.map((group) => group.id)).toEqual(['projects', 'items:a', 'items:b'])
    expect(groups[0].units.map((unit) => unit.rowId)).toEqual(['project:a', 'project:b'])
    expect(groups[1].units.map((unit) => unit.rowId)).toEqual([
      'chats:a',
      'experiments:a',
      'space:a:writing',
      'space:a:figures',
      'space:a:rebuttal',
      'space:a:library',
      'space:a:terminal'
    ])
  })

  it('carries what is open under a row with it, so Chats moves with its chats', () => {
    const rows = buildResearchTreeRows(source())
    const groups = researchTreeOrderGroups(rows)
    const chats = groups.find((group) => group.id === 'items:a')!.units[0]
    expect(chats.rowIds).toEqual(['chats:a', 'chat:a:c1'])
    const projectUnit = groups[0].units[0]
    expect(projectUnit.rowIds).toContain('space:a:terminal')
    expect(projectUnit.rowIds).not.toContain('project:b')
  })

  it('says where a row stands among those it can swap with, and nothing for the rest', () => {
    const rows = buildResearchTreeRows(source())
    const groups = researchTreeOrderGroups(rows)
    expect(researchOrderPlace(groups, 'space:a:library')).toMatchObject({ index: 5, count: 7 })
    expect(researchOrderPlace(groups, 'project:b')).toMatchObject({ index: 1, count: 2 })
    expect(researchOrderPlace(groups, 'home')).toBeNull()
    expect(researchOrderPlace(groups, 'chat:a:c1')).toBeNull()
  })

  it('keeps a space among the spaces: no group holds both a project and a row', () => {
    const rows = buildResearchTreeRows(source({ overrides: { 'project:b': true } }))
    for (const group of researchTreeOrderGroups(rows)) {
      const kinds = new Set(group.units.map((unit) => unit.subject.kind))
      expect(kinds.size).toBe(1)
    }
  })

  it('has no groups on the Home rows alone', () => {
    expect(researchTreeOrderGroups(buildResearchTreeRows(source({ projects: [] })))).toEqual([])
  })
})

describe('research sidebar drag geometry', () => {
  const boxes = [
    { top: 0, bottom: 28, mid: 14 },
    { top: 30, bottom: 58, mid: 44 },
    { top: 60, bottom: 88, mid: 74 }
  ]

  it('counts the rows the pointer is below the middle of', () => {
    expect([-10, 10, 14, 20, 50, 80, 400].map((y) => researchOrderGapAt(boxes, y))).toEqual([
      0, 0, 0, 1, 2, 3, 3
    ])
  })

  it('puts the line on the top edge of the row below the gap, or under the last row', () => {
    expect(researchOrderLineY(boxes, 0)).toBe(0)
    expect(researchOrderLineY(boxes, 2)).toBe(60)
    expect(researchOrderLineY(boxes, 3)).toBe(88)
    expect(researchOrderLineY([], 0)).toBeNull()
  })

  it('draws no line for the two gaps beside the dragged row itself', () => {
    expect([0, 1, 2, 3].map((gap) => researchOrderGapIsStay(1, gap))).toEqual([
      false,
      true,
      true,
      false
    ])
  })

  it('starts a drag only after the pointer has travelled a few pixels', () => {
    expect(researchOrderDragStarted(0, 0)).toBe(false)
    expect(researchOrderDragStarted(3, 3)).toBe(false)
    expect(researchOrderDragStarted(0, 5)).toBe(true)
    expect(researchOrderDragStarted(-4, 4)).toBe(true)
  })
})
