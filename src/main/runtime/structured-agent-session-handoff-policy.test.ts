import { describe, expect, it, vi } from 'vitest'
import type { AgentJournalRenderItem } from '../../shared/agent-session-journal-types'
import type { AgentSessionTurnCompletionEvent } from '../../shared/agent-session-wire'
import { StructuredAgentSessionHandoffPolicy } from './structured-agent-session-handoff-policy'

const SESSION = 'chat-1'
const WINDOW = 200_000

/** A finished turn whose provider reported `used` context tokens. */
function journal(used: number): AgentJournalRenderItem[] {
  const row = { revision: 1, observedAt: 1 }
  return [
    {
      ...row,
      itemId: 'user-1',
      sequence: 1,
      body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: 'Launch seed 2' }] }
    },
    {
      ...row,
      itemId: 'turn-1',
      sequence: 2,
      body: {
        kind: 'turn',
        turnId: 'turn-1',
        state: 'completed',
        contextUsage: {
          used: {
            kind: 'report',
            model: 'claude-sonnet-5',
            usedTokens: used,
            windowTokens: WINDOW,
            percentage: Math.round((used / WINDOW) * 100),
            categories: [],
            capturedAt: 1
          }
        }
      }
    }
  ]
}

function completion(awaitingUser?: true): AgentSessionTurnCompletionEvent {
  return {
    type: 'completion',
    completion: {
      scope: {
        executionHostId: 'local',
        wslDistro: null,
        workspaceId: 'workspace-1',
        workspaceKind: 'git-worktree'
      },
      sessionId: SESSION,
      turnId: 'turn-1',
      outcome: 'success',
      completedAt: 1,
      ...(awaitingUser ? { awaitingUser } : {})
    }
  }
}

function rig(options: { settings?: unknown; project?: string | null } = {}) {
  let used = 0
  let reviews = 0
  const handOff = vi.fn(async () => ({
    handedOff: true as const,
    mark: {
      beforeTokens: used,
      seedTokens: 900,
      brief: 'full' as const,
      trigger: 'policy' as const
    },
    seedClientMessageId: 'seed-1'
  }))
  const fingerprint = vi.fn(async () => ({
    digest: String(reviews),
    parts: { runs: {}, claims: [], proposals: {}, reviews, decisions: 0 }
  }))
  const policy = new StructuredAgentSessionHandoffPolicy(
    {
      subscribeTurnCompletions: () => () => {},
      journalSnapshot: async () => ({
        sessionId: SESSION,
        cursor: { epoch: 'e', sequence: 2 },
        items: journal(used),
        submissions: []
      })
    },
    {
      readSettings: () => options.settings ?? { handOffLongChats: true, handOffAt: '78' },
      chatDirectory: async () => '/work/paper',
      projectRoot: async () => (options.project === undefined ? '/work/paper' : options.project),
      fingerprint,
      handOff
    }
  )
  /** One turn end with `tokens` of context; `review` decides a review during the turn. */
  const turnEnd = (tokens: number, review = false) => {
    used = tokens
    reviews += review ? 1 : 0
    return policy.evaluate(SESSION)
  }
  return { policy, handOff, fingerprint, turnEnd }
}

describe('the turn-end handoff policy', () => {
  it('hands off past the point at a task boundary, read from the record fingerprint', async () => {
    const { handOff, fingerprint, turnEnd } = rig()
    // Below 60% the records are not read at all.
    expect(await turnEnd(100_000)).toMatchObject({ reason: 'below-threshold' })
    expect(fingerprint).not.toHaveBeenCalled()
    // The first read in the band is the baseline: nothing to compare yet.
    expect(await turnEnd(130_000, true)).toMatchObject({ reason: 'below-threshold' })
    expect(await turnEnd(165_000)).toMatchObject({ reason: 'no-task-boundary' })
    expect(handOff).not.toHaveBeenCalled()
    expect(await turnEnd(166_000, true)).toEqual({ handOff: true, fraction: 0.83 })
    expect(handOff).toHaveBeenCalledTimes(1)
    // The fresh session's first turn sets the growth baseline, so it never hands off at once.
    expect(await turnEnd(160_000, true)).toMatchObject({ reason: 'too-soon' })
    expect(await turnEnd(199_000, true)).toMatchObject({ reason: 'too-soon' })
    expect(await turnEnd(200_000, true)).toMatchObject({ handOff: true })
    expect(handOff).toHaveBeenCalledTimes(2)
  })

  it('never hands off a chat outside a research project, where no record can change', async () => {
    const { handOff, turnEnd } = rig({ project: null })
    await turnEnd(130_000)
    expect(await turnEnd(190_000)).toMatchObject({ reason: 'no-task-boundary' })
    expect(handOff).not.toHaveBeenCalled()
  })

  it('skips turns ending on a question to the person, and does nothing when turned off', async () => {
    const off = rig({ settings: { handOffLongChats: false } })
    expect(await off.turnEnd(190_000, true)).toBeNull()
    const { policy } = rig()
    const evaluate = vi.spyOn(policy, 'evaluate').mockResolvedValue(null)
    policy.observe(completion(true))
    policy.observe(completion())
    await vi.waitFor(() => expect(evaluate).toHaveBeenCalledTimes(1))
  })
})
