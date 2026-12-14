import { describe, expect, it } from 'vitest'
import type { ResearchHomeProject } from './research-home-projects'
import { chat, testTab } from './research-sidebar-tree.fixtures'
import {
  RESEARCH_TREE_ROWS_SHOWN,
  RESEARCH_TREE_SEARCH_MIN_EXPERIMENTS,
  buildResearchTreeRows,
  sortResearchTreeProjects,
  type ResearchTreeExperiment,
  type ResearchTreeRow,
  type ResearchTreeSource,
  type ResearchTreeTerminal
} from './research-sidebar-tree'
import { researchTreeKeyAction, researchTreeTabStop } from './research-sidebar-tree-keys'

function project(key: string, name = key): ResearchHomeProject {
  return {
    key,
    name,
    badgeColor: null,
    projectGroupId: null,
    lastVisitedAt: 0,
    workspaces: [
      {
        id: `wt-${key}`,
        executionHostId: undefined,
        name,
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

function experiment(id: string, runs = 1): ResearchTreeExperiment {
  return { id, name: id, runs, running: false, workspaceId: 'wt-a', hostId: 'local' }
}

function source(overrides: Partial<ResearchTreeSource> = {}): ResearchTreeSource {
  return {
    projects: [project('a'), project('b')],
    activeProjectKey: 'a',
    pinnedProjectKey: null,
    withHome: true,
    canCreateExperiments: true,
    overrides: {},
    conversations: (entry) => (entry.key === 'a' ? [chat('c1'), chat('c2')] : [chat('other')]),
    experiments: (entry) => (entry.key === 'a' ? [experiment('e1', 4), experiment('e2', 0)] : []),
    ...overrides
  }
}

const ids = (rows: readonly ResearchTreeRow[]): string[] => rows.map((row) => row.id)

describe('research sidebar tree rows', () => {
  it('lists Home, Deadlines and Compute, then every project folded except the open one', () => {
    const rows = buildResearchTreeRows(source())
    expect(ids(rows)).toEqual([
      'home',
      'planning',
      'compute',
      'project:a',
      'chats:a',
      'chat:a:c1',
      'chat:a:c2',
      'experiments:a',
      'space:a:writing',
      'space:a:figures',
      'space:a:rebuttal',
      'space:a:library',
      'space:a:terminal',
      'project:b'
    ])
    expect(rows.find((row) => row.id === 'project:a')).toMatchObject({
      expandable: true,
      expanded: true
    })
    expect(rows.find((row) => row.id === 'project:b')).toMatchObject({
      expandable: true,
      expanded: false
    })
  })

  it('opens a project the person unfolded and folds the one they folded', () => {
    const rows = buildResearchTreeRows(
      source({ overrides: { 'project:b': true, 'project:a': false, 'experiments:b': true } })
    )
    expect(ids(rows)).toContain('chat:b:other')
    expect(ids(rows)).not.toContain('chat:a:c1')
    expect(rows.find((row) => row.id === 'project:a')).toMatchObject({ expanded: false })
  })

  it('shows chats open and Experiments folded until the person opens them', () => {
    const folded = buildResearchTreeRows(source())
    expect(ids(folded)).not.toContain('experiment:a:e1')
    const open = buildResearchTreeRows(source({ overrides: { 'experiments:a': true } }))
    expect(ids(open)).toContain('experiment:a:e1')
    expect(open.find((row) => row.id === 'experiment:a:e1')).toMatchObject({
      kind: 'experiment',
      level: 3,
      parentId: 'experiments:a'
    })
    const chatsFolded = buildResearchTreeRows(source({ overrides: { 'chats:a': false } }))
    expect(ids(chatsFolded)).not.toContain('chat:a:c1')
  })

  it('lists chats in the order given, with no row for a new one', () => {
    const rows = buildResearchTreeRows(source())
    const chats = ids(rows).filter((id) => id.startsWith('chat:a'))
    expect(chats).toEqual(['chat:a:c1', 'chat:a:c2'])
    expect(rows.find((row) => row.id === 'chats:a')).toMatchObject({
      expandable: true,
      expanded: true,
      count: 2
    })
  })

  it('leaves a project with no chats a plain Chats row, started from its "+"', () => {
    const rows = buildResearchTreeRows(source({ conversations: () => [] }))
    expect(rows.find((row) => row.id === 'chats:a')).toMatchObject({
      expandable: false,
      expanded: false,
      count: 0
    })
  })

  it('lets the open project start an Experiment, and no other project', () => {
    const open = buildResearchTreeRows(
      source({ overrides: { 'experiments:a': true, 'project:b': true, 'experiments:b': true } })
    )
    expect(open.find((row) => row.id === 'experiments:a')).toMatchObject({ canCreate: true })
    expect(open.find((row) => row.id === 'experiments:b')).toMatchObject({ canCreate: false })
    expect(ids(open).filter((id) => id.startsWith('new-'))).toEqual([])
  })

  it('offers no new Experiment where a browser cannot make one', () => {
    const rows = buildResearchTreeRows(
      source({ canCreateExperiments: false, overrides: { 'experiments:a': true } })
    )
    expect(rows.find((row) => row.id === 'experiments:a')).toMatchObject({ canCreate: false })
    expect(ids(rows)).toContain('experiment:a:e1')
  })

  it('keeps an Experiments row with no list when another project has none', () => {
    const rows = buildResearchTreeRows(
      source({ experiments: () => [], overrides: { 'project:b': true } })
    )
    expect(rows.find((row) => row.id === 'experiments:a')).toMatchObject({
      expandable: false,
      canCreate: true,
      count: 0
    })
    expect(rows.find((row) => row.id === 'experiments:b')).toMatchObject({
      expandable: false,
      expanded: false,
      count: 0
    })
  })

  it('shows a few rows of a long list and a row for the rest', () => {
    const many = Array.from({ length: RESEARCH_TREE_ROWS_SHOWN + 3 }, (_, index) =>
      chat(`c${index}`)
    )
    const rows = buildResearchTreeRows(source({ conversations: () => many }))
    const shown = rows.filter((row) => row.kind === 'conversation' && row.project.key === 'a')
    expect(shown).toHaveLength(RESEARCH_TREE_ROWS_SHOWN)
    expect(rows.find((row) => row.kind === 'more')).toMatchObject({ hidden: 3, showingAll: false })
    const all = buildResearchTreeRows(
      source({ conversations: () => many, overrides: { 'more:chats:a': true } })
    )
    expect(
      all.filter((row) => row.kind === 'conversation' && row.project.key === 'a')
    ).toHaveLength(many.length)
    expect(all.find((row) => row.kind === 'more')).toMatchObject({ showingAll: true })
  })

  it('numbers rows among their siblings for assistive technology', () => {
    const rows = buildResearchTreeRows(source())
    expect(rows.find((row) => row.id === 'project:b')).toMatchObject({
      position: 5,
      siblings: 5,
      level: 1
    })
    expect(rows.find((row) => row.id === 'space:a:library')).toMatchObject({
      position: 6,
      siblings: 7,
      level: 2,
      parentId: 'project:a'
    })
    expect(rows.find((row) => row.id === 'chat:a:c2')).toMatchObject({
      position: 2,
      siblings: 2,
      level: 3
    })
  })

  it('reads chats and Experiments only for a project that is open', () => {
    const read: string[] = []
    buildResearchTreeRows(
      source({
        conversations: (entry) => {
          read.push(entry.key)
          return []
        }
      })
    )
    expect(read).toEqual(['a'])
  })

  it('shows a side its own project without a row for it, and no Home', () => {
    const rows = buildResearchTreeRows(source({ pinnedProjectKey: 'a', withHome: false }))
    expect(ids(rows)[0]).toBe('chats:a')
    expect(ids(rows)).not.toContain('project:a')
    expect(ids(rows)).not.toContain('home')
    expect(rows[0]).toMatchObject({ level: 1, parentId: null })
    expect(buildResearchTreeRows(source({ pinnedProjectKey: 'missing', withHome: false }))).toEqual(
      []
    )
  })

  it('lists no project rows with no projects', () => {
    expect(ids(buildResearchTreeRows(source({ projects: [], activeProjectKey: null })))).toEqual([
      'home',
      'planning',
      'compute'
    ])
  })
})

function archivedExperiment(id: string): ResearchTreeExperiment {
  return { ...experiment(id), archived: true, manageable: true }
}

describe('research sidebar tree Experiment filter', () => {
  const open = { 'experiments:a': true }

  it('lists live Experiments and leaves archived ones out until asked', () => {
    const experiments = () => [experiment('e1'), archivedExperiment('old')]
    const hidden = buildResearchTreeRows(source({ experiments, overrides: open }))
    expect(ids(hidden)).toContain('experiment:a:e1')
    expect(ids(hidden)).not.toContain('experiment:a:old')
    expect(hidden.find((row) => row.id === 'experiments:a')).toMatchObject({
      count: 1,
      archived: 1,
      showingArchived: false
    })
    const shown = buildResearchTreeRows(
      source({
        experiments,
        overrides: open,
        experimentFilter: () => ({ query: '', showArchived: true })
      })
    )
    expect(ids(shown)).toContain('experiment:a:old')
    expect(shown.find((row) => row.id === 'experiments:a')).toMatchObject({
      count: 1,
      showingArchived: true
    })
  })

  it('opens a list that only has archived Experiments', () => {
    const rows = buildResearchTreeRows(
      source({ canCreateExperiments: false, experiments: () => [archivedExperiment('old')] })
    )
    expect(rows.find((row) => row.id === 'experiments:a')).toMatchObject({
      expandable: true,
      count: 0,
      archived: 1
    })
  })

  it('adds a search row only for a long list, and keeps it while a query is typed', () => {
    const many = Array.from({ length: RESEARCH_TREE_SEARCH_MIN_EXPERIMENTS + 1 }, (_, index) =>
      experiment(`run-${index}`)
    )
    const short = buildResearchTreeRows(
      source({
        experiments: () => many.slice(0, RESEARCH_TREE_SEARCH_MIN_EXPERIMENTS),
        overrides: open
      })
    )
    expect(ids(short)).not.toContain('experiment-filter:a')
    const long = buildResearchTreeRows(source({ experiments: () => many, overrides: open }))
    expect(long.find((row) => row.id === 'experiment-filter:a')).toMatchObject({
      kind: 'experiment-filter',
      level: 3,
      parentId: 'experiments:a',
      shown: many.length,
      total: many.length
    })
    // The field comes first, before the list.
    const list = ids(long)
    expect(
      list.slice(list.indexOf('experiment-filter:a'), list.indexOf('more:experiments:a'))
    ).toEqual([
      'experiment-filter:a',
      'experiment:a:run-0',
      'experiment:a:run-1',
      'experiment:a:run-2',
      'experiment:a:run-3',
      'experiment:a:run-4',
      'experiment:a:run-5'
    ])
    const typed = buildResearchTreeRows(
      source({
        experiments: () => [experiment('alpha'), experiment('beta')],
        experimentFilter: () => ({ query: ' AL', showArchived: false }),
        overrides: open
      })
    )
    expect(typed.find((row) => row.kind === 'experiment-filter')).toMatchObject({
      shown: 1,
      total: 2
    })
    expect(ids(typed)).toContain('experiment:a:alpha')
    expect(ids(typed)).not.toContain('experiment:a:beta')
  })

  it('searches archived Experiments too once they are shown', () => {
    const rows = buildResearchTreeRows(
      source({
        experiments: () => [experiment('alpha'), archivedExperiment('alpha-old')],
        experimentFilter: () => ({ query: 'alpha', showArchived: true }),
        overrides: open
      })
    )
    expect(ids(rows)).toEqual(
      expect.arrayContaining(['experiment:a:alpha', 'experiment:a:alpha-old'])
    )
  })
})

describe('research sidebar tree Experiment chats', () => {
  const withChats: ResearchTreeExperiment = {
    ...experiment('e1'),
    manageable: true,
    chats: [testTab('t1', 'Plan the sweep'), testTab('t2', 'Debug the loss')]
  }

  it('lets an Experiment with chats open to them, folded until the person does', () => {
    const folded = buildResearchTreeRows(
      source({
        experiments: () => [withChats, experiment('e2')],
        overrides: { 'experiments:a': true }
      })
    )
    expect(folded.find((row) => row.id === 'experiment:a:e1')).toMatchObject({
      expandable: true,
      expanded: false
    })
    expect(folded.find((row) => row.id === 'experiment:a:e2')).toMatchObject({ expandable: false })
    expect(ids(folded).some((id) => id.startsWith('experiment-chat:'))).toBe(false)
    const open = buildResearchTreeRows(
      source({
        experiments: () => [withChats, experiment('e2')],
        overrides: { 'experiments:a': true, 'experiment:a:e1': true }
      })
    )
    const at = ids(open).indexOf('experiment:a:e1')
    expect(ids(open).slice(at, at + 4)).toEqual([
      'experiment:a:e1',
      'experiment-chat:a:e1:t1',
      'experiment-chat:a:e1:t2',
      'experiment:a:e2'
    ])
    expect(open.find((row) => row.id === 'experiment-chat:a:e1:t2')).toMatchObject({
      kind: 'experiment-chat',
      level: 4,
      parentId: 'experiment:a:e1',
      position: 2,
      siblings: 2
    })
  })

  it('walks into an Experiment with Right and back out with Left', () => {
    const rows = buildResearchTreeRows(
      source({
        experiments: () => [withChats],
        overrides: { 'experiments:a': true, 'experiment:a:e1': true }
      })
    )
    expect(researchTreeKeyAction(rows, 'experiment:a:e1', 'ArrowRight')).toEqual({
      kind: 'focus',
      id: 'experiment-chat:a:e1:t1'
    })
    expect(researchTreeKeyAction(rows, 'experiment-chat:a:e1:t1', 'ArrowLeft')).toEqual({
      kind: 'focus',
      id: 'experiment:a:e1'
    })
    expect(researchTreeKeyAction(rows, 'experiment:a:e1', 'ArrowLeft')).toEqual({
      kind: 'open',
      id: 'experiment:a:e1',
      open: false
    })
  })
})

const agent = (id: string, workspaceId = 'wt-a') => ({
  id,
  terminalId: `term-${id}`,
  label: `Agent ${id}`,
  workspaceId,
  hostId: 'local'
})

function terminalSource(terminal: ResearchTreeTerminal, overrides = {}): ResearchTreeSource {
  return source({
    terminal: () => terminal,
    overrides: { 'space:a:terminal': true, ...overrides }
  })
}

describe('research sidebar tree Terminal agents', () => {
  it('keeps Terminal a plain row where there are no terminals to list', () => {
    const rows = buildResearchTreeRows(source())
    expect(rows.find((row) => row.id === 'space:a:terminal')).toMatchObject({
      expandable: false,
      expanded: false
    })
  })

  it('folds Terminal by default and reads nothing for it until it is open', () => {
    const read: string[] = []
    const rows = buildResearchTreeRows(
      source({
        terminal: (entry) => {
          read.push(entry.key)
          return { groups: [], tasks: [] }
        }
      })
    )
    expect(rows.find((row) => row.id === 'space:a:terminal')).toMatchObject({
      expandable: true,
      expanded: false
    })
    expect(read).toEqual([])
  })

  it('says so when nothing is running', () => {
    const rows = buildResearchTreeRows(terminalSource({ groups: [], tasks: [] }))
    expect(rows.find((row) => row.id === 'terminal-empty:a')).toMatchObject({
      kind: 'terminal-empty',
      level: 3,
      parentId: 'space:a:terminal'
    })
  })

  it('lists the agents of one workspace straight under Terminal, tasks after them', () => {
    const rows = buildResearchTreeRows(
      terminalSource({
        groups: [
          {
            workspaceId: 'wt-a',
            hostId: 'local',
            name: 'Atlas',
            branch: 'main',
            agents: [agent('1'), agent('2')]
          }
        ],
        tasks: [
          {
            id: 'd1',
            task: 'Rerun the sweep',
            phase: 'running',
            detail: 'Agent working',
            sourceWorkspaceId: 'wt-a',
            workspaceId: 'wt-a',
            hostId: 'local',
            tabId: 'tab-d'
          }
        ]
      })
    )
    const at = ids(rows).indexOf('space:a:terminal')
    expect(ids(rows).slice(at, at + 4)).toEqual([
      'space:a:terminal',
      'terminal-agent:a:1',
      'terminal-agent:a:2',
      'terminal-task:a:d1'
    ])
    expect(rows.find((row) => row.id === 'terminal-agent:a:2')).toMatchObject({
      level: 3,
      parentId: 'space:a:terminal',
      position: 2,
      siblings: 3
    })
  })

  it('names each workspace when several have agents, and folds them one by one', () => {
    const workbench: ResearchTreeTerminal = {
      groups: [
        {
          workspaceId: 'wt-a',
          hostId: 'local',
          name: 'Atlas',
          branch: 'main',
          agents: [agent('1')]
        },
        {
          workspaceId: 'wt-a2',
          hostId: 'local',
          name: 'Atlas copy',
          branch: 'try',
          agents: [agent('2', 'wt-a2')]
        },
        { workspaceId: 'wt-a3', hostId: 'local', name: 'Idle', branch: null, agents: [] }
      ],
      tasks: []
    }
    const rows = buildResearchTreeRows(terminalSource(workbench))
    expect(ids(rows).filter((id) => id.startsWith('terminal-'))).toEqual([
      'terminal-worktree:a:wt-a',
      'terminal-agent:a:1',
      'terminal-worktree:a:wt-a2',
      'terminal-agent:a:2'
    ])
    expect(rows.find((row) => row.id === 'terminal-agent:a:2')).toMatchObject({
      level: 4,
      parentId: 'terminal-worktree:a:wt-a2'
    })
    expect(rows.find((row) => row.id === 'terminal-worktree:a:wt-a')).toMatchObject({
      expandable: true,
      expanded: true,
      count: 1
    })
    const folded = buildResearchTreeRows(
      terminalSource(workbench, { 'terminal-worktree:a:wt-a': false })
    )
    expect(ids(folded)).not.toContain('terminal-agent:a:1')
    expect(ids(folded)).toContain('terminal-agent:a:2')
  })
})

describe('research sidebar tree project order', () => {
  it('lists projects by name, not by when they were opened', () => {
    const recent = [project('c', 'Zeta'), project('a', 'alpha 10'), project('b', 'Alpha 9')]
    expect(sortResearchTreeProjects(recent).map((entry) => entry.name)).toEqual([
      'Alpha 9',
      'alpha 10',
      'Zeta'
    ])
    expect(recent.map((entry) => entry.key)).toEqual(['c', 'a', 'b'])
  })
})

describe('research sidebar tree keys', () => {
  const rows = buildResearchTreeRows(source({ overrides: { 'experiments:a': true } }))

  it('walks the rows with Up and Down and stops at the ends', () => {
    expect(researchTreeKeyAction(rows, 'home', 'ArrowDown')).toEqual({
      kind: 'focus',
      id: 'planning'
    })
    expect(researchTreeKeyAction(rows, 'planning', 'ArrowUp')).toEqual({
      kind: 'focus',
      id: 'home'
    })
    expect(researchTreeKeyAction(rows, 'home', 'ArrowUp')).toEqual({ kind: 'focus', id: 'home' })
    const last = rows.at(-1)!.id
    expect(researchTreeKeyAction(rows, last, 'ArrowDown')).toEqual({ kind: 'focus', id: last })
    expect(researchTreeKeyAction(rows, 'home', 'End')).toEqual({ kind: 'focus', id: last })
    expect(researchTreeKeyAction(rows, last, 'Home')).toEqual({ kind: 'focus', id: 'home' })
  })

  it('starts from the top with nothing focused', () => {
    expect(researchTreeKeyAction(rows, null, 'ArrowDown')).toEqual({ kind: 'focus', id: 'home' })
  })

  it('folds an open project with Left, then goes to its parent', () => {
    expect(researchTreeKeyAction(rows, 'project:a', 'ArrowLeft')).toEqual({
      kind: 'open',
      id: 'project:a',
      open: false
    })
    expect(researchTreeKeyAction(rows, 'chats:a', 'ArrowLeft')).toEqual({
      kind: 'open',
      id: 'chats:a',
      open: false
    })
    expect(researchTreeKeyAction(rows, 'space:a:library', 'ArrowLeft')).toEqual({
      kind: 'focus',
      id: 'project:a'
    })
    expect(researchTreeKeyAction(rows, 'home', 'ArrowLeft')).toBeNull()
  })

  it('opens a folded project with Right, then goes to its first row', () => {
    expect(researchTreeKeyAction(rows, 'project:b', 'ArrowRight')).toEqual({
      kind: 'open',
      id: 'project:b',
      open: true
    })
    expect(researchTreeKeyAction(rows, 'project:a', 'ArrowRight')).toEqual({
      kind: 'focus',
      id: 'chats:a'
    })
    expect(researchTreeKeyAction(rows, 'space:a:library', 'ArrowRight')).toBeNull()
    expect(researchTreeKeyAction(rows, 'home', 'ArrowRight')).toBeNull()
  })

  it('opens the row with Enter or Space', () => {
    expect(researchTreeKeyAction(rows, 'space:a:figures', 'Enter')).toEqual({
      kind: 'activate',
      id: 'space:a:figures'
    })
    expect(researchTreeKeyAction(rows, 'chat:a:c1', ' ')).toEqual({
      kind: 'activate',
      id: 'chat:a:c1'
    })
    expect(researchTreeKeyAction(rows, null, 'Enter')).toBeNull()
  })

  it('ignores other keys and an empty tree', () => {
    expect(researchTreeKeyAction(rows, 'home', 'a')).toBeNull()
    expect(researchTreeKeyAction([], null, 'ArrowDown')).toBeNull()
  })
})

describe('research sidebar tree tab stop', () => {
  const rows = buildResearchTreeRows(source())

  it('rests on the focused row, else the open project, else the top', () => {
    expect(researchTreeTabStop(rows, 'space:a:library', 'a')).toBe('space:a:library')
    expect(researchTreeTabStop(rows, 'gone', 'a')).toBe('project:a')
    expect(researchTreeTabStop(rows, null, null)).toBe('home')
    expect(researchTreeTabStop([], null, null)).toBeNull()
  })
})
