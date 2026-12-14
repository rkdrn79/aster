import { describe, expect, it } from 'vitest'
import { chat } from './research-sidebar-tree.fixtures'
import { buildResearchTreeRows, type ResearchTreeSource } from './research-sidebar-tree'
import { researchTreeSections } from './research-sidebar-tree-sections'
import type { ResearchHomeProject } from './research-home-projects'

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
    projects: [project('a'), project('b'), project('c')],
    activeProjectKey: 'a',
    pinnedProjectKey: null,
    withHome: true,
    canCreateExperiments: true,
    overrides: { 'project:b': true },
    conversations: () => [chat('c1')],
    experiments: () => [],
    ...overrides
  }
}

describe('research tree sections', () => {
  it('draws each project with everything under it as one unit, after the top rows', () => {
    const sections = researchTreeSections(buildResearchTreeRows(source()))
    expect(sections.map((section) => section.kind)).toEqual([
      'rows',
      'project',
      'project',
      'project'
    ])
    const [top, a, b, c] = sections
    expect(top.kind === 'rows' && top.rows.map((row) => row.id)).toEqual([
      'home',
      'planning',
      'compute'
    ])
    expect(a.kind === 'project' && a.children.map((row) => row.id)).toContain('chat:a:c1')
    expect(b.kind === 'project' && b.children.map((row) => row.id)).toContain('chat:b:c1')
    // A folded project is its row alone.
    expect(c.kind === 'project' && c.children).toEqual([])
  })

  it("leaves a side's rows ungrouped, since it has no project row", () => {
    const sections = researchTreeSections(
      buildResearchTreeRows(source({ pinnedProjectKey: 'a', withHome: false }))
    )
    expect(sections).toHaveLength(1)
    expect(sections[0].kind).toBe('rows')
  })
})
