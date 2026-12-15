import { describe, expect, it, vi } from 'vitest'
import { fixtureItem } from './phone-inbox-fixtures'
import type { PhoneInboxEntry } from './phone-inbox-model'
import {
  openPhoneInboxChat,
  planPhoneInboxChat,
  runPhoneInboxChat,
  type PhoneInboxChatDeps
} from './phone-inbox-open-chat'
import type { PhoneSession } from '../phone-sessions'

const WORKTREE = 'repo-1::/work/lora'

const session = (overrides: Partial<PhoneSession> = {}): PhoneSession => ({
  worktreeId: WORKTREE,
  tabId: 'tab-1',
  leafId: null,
  contentType: 'agent-session',
  title: 'Claude',
  state: 'working',
  agentType: 'claude',
  detail: '',
  activityAt: 1,
  stateSince: 1,
  running: true,
  idleShell: false,
  ...overrides
})

const entry = (kind: Parameters<typeof fixtureItem>[0], hostId = 'vega'): PhoneInboxEntry => ({
  hostId,
  hostName: hostId === 'vega' ? 'VEGA' : 'Beta',
  item: fixtureItem(kind)
})

function deps(overrides: Partial<PhoneInboxChatDeps> = {}) {
  const calls: string[] = []
  const value: PhoneInboxChatDeps = {
    activeHostId: 'vega',
    sessions: [],
    sessionIdOf: () => null,
    prefillComposer: vi.fn(() => void calls.push('prefill')),
    openSession: vi.fn(() => void calls.push('open')),
    pushNewAgent: vi.fn(() => void calls.push('new-agent')),
    closeSheet: vi.fn(() => void calls.push('close')),
    ...overrides
  }
  return { value, calls }
}

describe('where "ask the agent" goes', () => {
  it('opens the workspace chat with the reply waiting, after closing the sheet', () => {
    const chat = session()
    const { value, calls } = deps({ sessions: [chat] })
    const route = openPhoneInboxChat(entry('claim-mismatch'), 'Fix the claim', value)
    expect(route).toEqual({ kind: 'session', session: chat })
    expect(value.prefillComposer).toHaveBeenCalledWith(chat, 'Fix the claim')
    expect(value.openSession).toHaveBeenCalledWith(chat)
    expect(calls).toEqual(['close', 'prefill', 'open'])
    expect(value.pushNewAgent).not.toHaveBeenCalled()
  })

  it('prefers the most urgent running agent chat of that workspace, not another workspace or a terminal', () => {
    const wrongWorkspace = session({ worktreeId: 'other', tabId: 'a' })
    const terminal = session({ contentType: 'terminal', tabId: 'b' })
    const stopped = session({ running: false, tabId: 'c' })
    const right = session({ tabId: 'd' })
    const route = planPhoneInboxChat(entry('claim-unbacked'), {
      activeHostId: 'vega',
      sessions: [wrongWorkspace, terminal, stopped, right],
      sessionIdOf: () => null
    })
    expect(route).toEqual({ kind: 'session', session: right })
  })

  it('opens the New agent form with the reply when no chat is open', () => {
    const { value, calls } = deps({ sessions: [session({ contentType: 'terminal' })] })
    const route = openPhoneInboxChat(entry('watch-failure'), 'Check the Run', value)
    expect(route).toEqual({ kind: 'new-agent', worktreeId: WORKTREE })
    expect(value.pushNewAgent).toHaveBeenCalledWith(WORKTREE, 'Check the Run')
    expect(value.openSession).not.toHaveBeenCalled()
    expect(calls).toEqual(['close', 'new-agent'])
  })

  it('finds the agent a hook notice names by its session id, then by its pane', () => {
    const other = session({ tabId: 'tab-other' })
    const named = session({ tabId: 'tab-named', contentType: 'agent-session' })
    const sessionIdOf = (candidate: PhoneSession) =>
      candidate.tabId === 'tab-named' ? 'session-1' : 'session-x'
    const byId = planPhoneInboxChat(entry('escalation'), {
      activeHostId: 'vega',
      sessions: [other, named],
      sessionIdOf
    })
    expect(byId).toEqual({ kind: 'session', session: named })

    const terminal = session({ tabId: 'pane-1', contentType: 'terminal' })
    const byPane = planPhoneInboxChat(entry('escalation'), {
      activeHostId: 'vega',
      sessions: [other, terminal],
      sessionIdOf: () => null
    })
    expect(byPane).toEqual({ kind: 'session', session: terminal })
  })

  it('moves nothing for an item on a server the phone is not driving', () => {
    const { value } = deps({ sessions: [session()] })
    const route = openPhoneInboxChat(entry('escalation', 'beta'), 'Reply', value)
    expect(route).toEqual({ kind: 'other-server', hostId: 'beta', hostName: 'Beta' })
    expect(value.closeSheet).not.toHaveBeenCalled()
    expect(value.openSession).not.toHaveBeenCalled()
    expect(value.pushNewAgent).not.toHaveBeenCalled()
  })

  it('runs a route it was given, without planning again', () => {
    const { value } = deps()
    runPhoneInboxChat({ kind: 'new-agent', worktreeId: 'w' }, 'Reply', value)
    expect(value.pushNewAgent).toHaveBeenCalledWith('w', 'Reply')
  })
})
