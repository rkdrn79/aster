import { describe, expect, it, vi } from 'vitest'
import type { AgentJournalRenderItem } from '../../shared/agent-session-journal-types'
import type { AgentSessionTurnCompletionEvent } from '../../shared/agent-session-wire'
import { structuredAgentSessionCommandTurn } from '../../shared/structured-agent-session-command-turn-identity'
import { CLAUDE_STRUCTURED_AGENT } from '../claude/claude-structured-agent-definition'
import { CODEX_STRUCTURED_AGENT } from '../codex/codex-structured-agent-definition'
import type { AgentSessionAutoCompactResult } from './structured-agent-session-auto-compact'
import { StructuredAgentSessionHandoffPolicy } from './structured-agent-session-handoff-policy'

const SESSION = 'chat-1'
const WINDOW = 200_000
const ROW = { revision: 1, observedAt: 1 }

/** What each agent declares, as the host's registry reads it. */
const COMPACTS: Record<string, boolean> = {
  claude: CLAUDE_STRUCTURED_AGENT.capabilities.compact,
  codex: CODEX_STRUCTURED_AGENT.capabilities.compact,
  // An agent with no summary of its own to ask for.
  gemini: false
}

/** The person's messages so far, then a finished turn whose provider reported `used` tokens. */
function journal(used: number, personMessages: number): AgentJournalRenderItem[] {
  const messages: AgentJournalRenderItem[] = Array.from({ length: personMessages }, (_, index) => ({
    ...ROW,
    itemId: `user-${index}`,
    sequence: index + 1,
    body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: `Request ${index}` }] }
  }))
  return [
    ...messages,
    {
      ...ROW,
      itemId: 'turn-1',
      sequence: personMessages + 1,
      body: {
        kind: 'turn',
        turnId: 'turn-1',
        state: 'completed',
        contextUsage: {
          used: {
            kind: 'report',
            model: 'model-1',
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

function completion(turnId = 'turn-1', awaitingUser?: true): AgentSessionTurnCompletionEvent {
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
      turnId,
      outcome: 'success',
      completedAt: 1,
      ...(awaitingUser ? { awaitingUser } : {})
    }
  }
}

type RigOptions = {
  settings?: unknown
  project?: string | null
  provider?: string
  compactAnswer?: AgentSessionAutoCompactResult
}

function rig(options: RigOptions = {}) {
  let used = 0
  let reviews = 0
  let personMessages = 1
  const provider = options.provider ?? 'claude'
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
  const compact = vi.fn(
    async (): Promise<AgentSessionAutoCompactResult> => options.compactAnswer ?? { compacted: true }
  )
  const fingerprint = vi.fn(async () => ({
    digest: String(reviews),
    parts: { runs: {}, claims: [], proposals: {}, reviews, decisions: 0 }
  }))
  const policy = new StructuredAgentSessionHandoffPolicy(
    {
      subscribeTurnCompletions: () => () => {},
      journalSnapshot: async () => ({
        sessionId: SESSION,
        cursor: { epoch: 'e', sequence: personMessages + 1 },
        items: journal(used, personMessages),
        submissions: []
      })
    },
    {
      readSettings: () => options.settings ?? {},
      chatDirectory: async () => '/work/paper',
      projectRoot: async () => (options.project === undefined ? '/work/paper' : options.project),
      fingerprint,
      handOff,
      canCompact: () => COMPACTS[provider] === true,
      compact
    }
  )
  /** One turn end with `tokens` of context; `review` decides a review during the turn. */
  const turnEnd = (tokens: number, review = false) => {
    used = tokens
    reviews += review ? 1 : 0
    return policy.evaluate(SESSION)
  }
  const personSends = () => {
    personMessages += 1
  }
  return { policy, handOff, compact, fingerprint, turnEnd, personSends }
}

describe('the turn-end long chat policy', () => {
  it.each(['claude', 'codex'])(
    'summarizes a %s chat in place past the point at a task boundary, by default',
    async (provider) => {
      const { handOff, compact, fingerprint, turnEnd } = rig({ provider })
      // Below 60% the records are not read at all.
      expect(await turnEnd(100_000)).toMatchObject({ reason: 'below-threshold' })
      expect(fingerprint).not.toHaveBeenCalled()
      // The first read in the band is the baseline: nothing to compare yet.
      expect(await turnEnd(130_000, true)).toMatchObject({ reason: 'below-threshold' })
      expect(await turnEnd(165_000)).toMatchObject({ reason: 'no-task-boundary' })
      expect(compact).not.toHaveBeenCalled()
      expect(await turnEnd(166_000, true)).toEqual({ act: true, action: 'compact', fraction: 0.83 })
      expect(compact).toHaveBeenCalledWith(SESSION, { contextPercent: 83, thresholdPercent: 78 })
      expect(handOff).not.toHaveBeenCalled()
    }
  )

  it('waits for 40k tokens of growth after a summary before the next one', async () => {
    const { compact, turnEnd } = rig()
    await turnEnd(130_000)
    expect(await turnEnd(166_000, true)).toMatchObject({ act: true })
    // The first turn after the summary sets the baseline, however full the context still reads.
    expect(await turnEnd(170_000, true)).toMatchObject({ reason: 'too-soon' })
    expect(await turnEnd(209_000, true)).toMatchObject({ reason: 'too-soon' })
    expect(compact).toHaveBeenCalledTimes(1)
    expect(await turnEnd(210_000, true)).toMatchObject({ act: true })
    expect(compact).toHaveBeenCalledTimes(2)
  })

  it('acts twice in a row at most, until the person sends a message', async () => {
    const { compact, turnEnd, personSends } = rig()
    /** A summary's drop, then the band's first read of the records, then a boundary past the point. */
    const cycle = async (after: number) => {
      await turnEnd(after, true)
      await turnEnd(130_000)
      return turnEnd(160_000, true)
    }
    await turnEnd(130_000)
    expect(await turnEnd(160_000, true)).toMatchObject({ act: true })
    expect(await cycle(100_000)).toMatchObject({ act: true })
    expect(await cycle(110_000)).toMatchObject({ reason: 'too-many-in-a-row' })
    expect(compact).toHaveBeenCalledTimes(2)
    personSends()
    expect(await turnEnd(160_000, true)).toMatchObject({ act: true, action: 'compact' })
    expect(compact).toHaveBeenCalledTimes(3)
  })

  it('tries again at the next boundary when the chat refused the summary as busy', async () => {
    const { compact, turnEnd } = rig({ compactAnswer: { compacted: false, reason: 'busy' } })
    await turnEnd(130_000)
    expect(await turnEnd(160_000, true)).toMatchObject({ act: true })
    // Nothing started, so no growth is owed.
    expect(await turnEnd(161_000, true)).toMatchObject({ act: true })
    expect(compact).toHaveBeenCalledTimes(2)
  })

  it('hands off only when the person chose a fresh session', async () => {
    const { handOff, compact, turnEnd } = rig({ settings: { longChats: 'handoff' } })
    await turnEnd(130_000)
    expect(await turnEnd(166_000, true)).toEqual({ act: true, action: 'handoff', fraction: 0.83 })
    expect(handOff).toHaveBeenCalledTimes(1)
    expect(compact).not.toHaveBeenCalled()
    // The fresh session's first turn sets the growth baseline, so it never hands off at once.
    expect(await turnEnd(160_000, true)).toMatchObject({ reason: 'too-soon' })
  })

  it('does nothing when left to the agent, or for an agent that cannot summarize', async () => {
    for (const options of [
      { settings: { longChats: 'agent' } },
      // A switch saved off before the choice existed.
      { settings: { handOffLongChats: false } },
      { provider: 'gemini' }
    ]) {
      const { handOff, compact, fingerprint, turnEnd } = rig(options)
      expect(await turnEnd(130_000, true)).toBeNull()
      expect(await turnEnd(190_000, true)).toBeNull()
      expect(compact).not.toHaveBeenCalled()
      // Never a handoff the person did not choose.
      expect(handOff).not.toHaveBeenCalled()
      expect(fingerprint).not.toHaveBeenCalled()
    }
  })

  it('never acts on a chat outside a research project, where no record can change', async () => {
    const { compact, turnEnd } = rig({ project: null })
    await turnEnd(130_000)
    expect(await turnEnd(190_000)).toMatchObject({ reason: 'no-task-boundary' })
    expect(compact).not.toHaveBeenCalled()
  })

  it('reads only finished turns: not one waiting on the person, nor a summary of its own', async () => {
    const { policy } = rig()
    const evaluate = vi.spyOn(policy, 'evaluate').mockResolvedValue(null)
    policy.observe(completion('turn-1', true))
    policy.observe(completion(structuredAgentSessionCommandTurn('cmid-1').turnId))
    policy.observe(completion())
    await vi.waitFor(() => expect(evaluate).toHaveBeenCalledTimes(1))
  })
})
