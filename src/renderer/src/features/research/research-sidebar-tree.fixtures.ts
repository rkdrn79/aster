import type { Tab } from '../../../../shared/tab-types'
import type { ResearchHomeProject } from './research-home-projects'
import type { ResearchTreeConversation, ResearchTreeExperiment } from './research-sidebar-tree'

function project(key: string, name: string): ResearchHomeProject {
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

export const PROJECTS: ResearchHomeProject[] = [project('a', 'Atlas'), project('b', 'Borealis')]

export function testTab(id: string, label: string): Tab {
  return {
    id,
    entityId: `session-${id}`,
    groupId: 'group-1',
    worktreeId: 'wt-a',
    contentType: 'agent-session',
    label,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 0
  }
}

export function chat(id: string, label = id): ResearchTreeConversation {
  return { tab: testTab(id, label) }
}

export const CHATS = [chat('chat-1', 'Chat one'), chat('chat-2', 'Chat two')]

export const EXPERIMENTS: ResearchTreeExperiment[] = [
  { id: 'e1', name: 'baseline', runs: 4, running: true, workspaceId: 'wt-a', hostId: 'local' },
  { id: 'e2', name: 'ablation', runs: 0, running: false, workspaceId: 'wt-a', hostId: 'local' }
]
