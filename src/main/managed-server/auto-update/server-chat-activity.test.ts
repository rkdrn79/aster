import { describe, expect, it, vi } from 'vitest'
import type { AgentSessionStatusSummary } from '../../../shared/agent-session-wire'
import type { AgentChildWorkView } from '../../../shared/agent-status-child-work-view'
import {
  continueChatsCutByUpdate,
  readServerChatActivity,
  summarizeChatActivity,
  type ServerChatCaller
} from './server-chat-activity'
import { cutChatHistory, turnItemId } from './server-chat-cut-history.test-fixture'

const NOW = 1_800_000_000_000

function session(
  sessionId: string,
  patch: Partial<AgentSessionStatusSummary>
): AgentSessionStatusSummary {
  const summary: AgentSessionStatusSummary = {
    sessionId,
    workspaceId: 'w',
    agent: 'claude',
    status: 'idle',
    latestPrompt: '',
    updatedAt: NOW - 10 * 60_000,
    ...patch
  }
  return summary
}

function child(
  id: string,
  kind: AgentChildWorkView['kind'],
  patch: Partial<AgentChildWorkView> = {}
): AgentChildWorkView {
  return {
    id,
    kind,
    state: 'working',
    membership: 'live',
    firstObservedAt: NOW - 60_000,
    observedAt: NOW - 1_000,
    stoppable: true,
    invocation: { invocationId: `${id}-run`, generation: 1 },
    ...patch
  }
}

function watch(owner: string | null, patch: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: `watch-${owner}`, owner, state: 'active', notify: 'self', ...patch }
}

describe('which chats an update would cut', () => {
  it('counts replies in progress and live agents waiting on the user, not settled chats', () => {
    const activity = summarizeChatActivity(
      [
        session('working', { status: 'working', hostExecutionOwned: true }),
        session('asking', { status: 'attention', hostExecutionOwned: true }),
        session('starting', {
          status: 'idle',
          hostExecutionOwned: true,
          hostExecutionPhase: 'starting'
        }),
        session('done-unread', { status: 'attention' }),
        session('idle', { status: 'idle' }),
        session('just-moved', { status: 'idle', updatedAt: NOW - 5_000 })
      ],
      NOW
    )
    expect(activity.busy.map((chat) => chat.sessionId)).toEqual(['working', 'asking', 'starting'])
    expect(activity.recent).toEqual(['just-moved'])
  })

  it('holds for a chat whose turn ended while its background shells or subagents still run', () => {
    const activity = summarizeChatActivity(
      [
        session('shell', {
          hostExecutionOwned: true,
          children: [child('bash-1', 'command'), child('monitor-1', 'monitor')]
        }),
        session('subagent', {
          hostExecutionOwned: true,
          children: [child('review', 'agent', { state: 'waiting' })]
        }),
        // An older host lists only live task rows, some without a state.
        session('legacy', {
          hostExecutionOwned: true,
          backgroundTasks: [{ id: 'task-1', kind: 'command' }]
        }),
        session('working-with-shell', {
          status: 'working',
          hostExecutionOwned: true,
          children: [child('bash-2', 'command')]
        })
      ],
      NOW
    )
    expect(activity.busy.map((chat) => chat.sessionId)).toEqual(['working-with-shell'])
    expect(activity.waiting).toEqual([
      { sessionId: 'shell', agent: 'claude', tasks: 2, subagents: 0, watches: 0 },
      { sessionId: 'subagent', agent: 'claude', tasks: 0, subagents: 1, watches: 0 },
      { sessionId: 'legacy', agent: 'claude', tasks: 1, subagents: 0, watches: 0 }
    ])
    expect(activity.background).toEqual(['shell', 'subagent', 'legacy', 'working-with-shell'])
  })

  it('does not hold for finished, unverifiable or orphaned background rows', () => {
    const activity = summarizeChatActivity(
      [
        session('finished', {
          hostExecutionOwned: true,
          children: [
            child('done', 'agent', { membership: 'settled', state: 'done' }),
            child('ended-under-provider', 'command', { state: 'unverifiable' }),
            child('quiet', 'agent', { state: 'idle' })
          ]
        }),
        // No provider runs this chat, so no shell or subagent of it can.
        session('no-provider', { children: [child('stale', 'command')] }),
        session('legacy-done', {
          hostExecutionOwned: true,
          backgroundTasks: [{ id: 'task-2', kind: 'agent', state: 'done' }]
        })
      ],
      NOW
    )
    expect(activity.waiting).toEqual([])
    expect(activity.background).toEqual([])
  })

  it('holds for a chat that waits on its own research watch, and only its own', async () => {
    const caller: ServerChatCaller = {
      statusSnapshot: async () => [
        session('watcher', {}),
        session('watcher-recent', { updatedAt: NOW - 5_000 }),
        session('idle', {})
      ],
      call: vi.fn(async () => ({
        watches: [
          watch('chat watcher'),
          watch('chat watcher', { id: 'second' }),
          watch('chat watcher-recent'),
          watch('chat idle', { state: 'done' }),
          watch('chat idle', { state: 'active', notify: 'none' }),
          watch('terminal term_1'),
          watch(null)
        ]
      }))
    }
    const activity = await readServerChatActivity(caller, NOW)
    expect(caller.call).toHaveBeenCalledWith('researchRun.watchList', {})
    expect(activity?.waiting).toEqual([
      { sessionId: 'watcher', agent: 'claude', tasks: 0, subagents: 0, watches: 2 },
      { sessionId: 'watcher-recent', agent: 'claude', tasks: 0, subagents: 0, watches: 1 }
    ])
    // A watch survives the restart, so it is no background work an update ends.
    expect(activity?.background).toEqual([])
    expect(activity?.recent).toEqual(['watcher-recent'])
  })

  it('reads the chats of a host that cannot list research watches', async () => {
    const caller: ServerChatCaller = {
      statusSnapshot: async () => [session('working', { status: 'working' })],
      call: async () => {
        throw new Error('Unknown method: researchRun.watchList')
      }
    }
    expect(await readServerChatActivity(caller, NOW)).toMatchObject({
      busy: [{ sessionId: 'working' }],
      waiting: []
    })
  })

  it('reads an unreachable server as unknown, never as idle', async () => {
    const caller: ServerChatCaller = {
      statusSnapshot: async () => {
        throw new Error('connect ECONNREFUSED')
      },
      call: vi.fn()
    }
    expect(await readServerChatActivity(caller, NOW)).toBeNull()
  })
})

describe('continuing the chats an update cut', () => {
  it('continues a cut chat on its cut turn and leaves an uncut one alone', async () => {
    const call = vi.fn(async (method: string, params: unknown) => {
      if (method === 'agentSession.history') {
        return Reflect.get(Object(params), 'sessionId') === 'chat-cut'
          ? cutChatHistory()
          : { ok: true, page: { items: [], submissions: [] } }
      }
      return { sessionId: 'chat-cut', outcome: 'continued' }
    })
    const continued = await continueChatsCutByUpdate({ statusSnapshot: async () => [], call }, [
      'chat-cut',
      'chat-idle',
      'chat-cut'
    ])
    expect(continued).toEqual(['chat-cut'])
    expect(call).toHaveBeenCalledWith('agentSession.continueInterrupted', {
      sessionId: 'chat-cut',
      turnItemId
    })
    expect(
      call.mock.calls.filter(([method]) => method === 'agentSession.continueInterrupted')
    ).toHaveLength(1)
  })

  it('does not count a continuation the host refused', async () => {
    const call = vi.fn(async (method: string) =>
      method === 'agentSession.history' ? cutChatHistory() : { outcome: 'refused' }
    )
    expect(
      await continueChatsCutByUpdate({ statusSnapshot: async () => [], call }, ['chat-cut'])
    ).toEqual([])
  })
})
