import { describe, expect, it } from 'vitest'
import {
  classifyResearchHubConversations,
  type ResearchHubChat
} from './research-hub-conversations'
import { researchHubSessionId } from './research-hub-chat'

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }

function chat(entityId: string, createdAt: number): ResearchHubChat {
  return {
    id: `structured-agent-session-${entityId}`,
    entityId,
    groupId: 'group-1',
    worktreeId: 'wt-1',
    contentType: 'agent-session',
    label: entityId,
    customLabel: null,
    color: null,
    sortOrder: 0,
    agentSessionAgent: 'claude',
    createdAt,
    lastFocusedAt: createdAt
  }
}

describe('graph workers in the hub', () => {
  it('keeps a graph node’s worker chat out of the hub list and never picks it as the hub chat', () => {
    const chats = [chat('person-chat', 1), chat('graph-worker', 2)]
    const workers = new Set(['graph-worker'])
    const { hubChats } = classifyResearchHubConversations(chats, SCOPE, null, null, workers)
    expect(hubChats.map((tab) => tab.entityId)).toEqual(['person-chat'])
    expect(researchHubSessionId(undefined, chats, hubChats)).toBe('person-chat')
    // "Open worker" binds it on purpose, and then the hub shows it.
    expect(researchHubSessionId('graph-worker', chats, hubChats)).toBe('graph-worker')
  })
})
