import { describe, expect, it } from 'vitest'
import {
  claimCards,
  figureCards,
  proposalCards,
  rebuttalCards,
  researchChatCardScopeForHome,
  skeletonCards,
  unbackedCards,
  watchCards,
  watchParkedCards
} from './research-chat-card-sources'
import {
  AT,
  testClaim,
  testExperiment,
  testFigureEntry,
  testPaperChange,
  testPlacement,
  testProposal,
  testRebuttal,
  testReplyProposal,
  testSkeleton,
  testWatch
} from './research-chat-card.test-support'
import { testMirrorRequest } from './research-chat-card-mirror.test-support'

describe('proposal cards', () => {
  it('keeps only proposals that wait for approval, anchored at when the agent proposed them', () => {
    const experiment = testExperiment()
    const cards = proposalCards([
      {
        experiment,
        proposals: [
          testProposal({ id: 'p-1' }),
          testProposal({ id: 'p-2', state: 'approved' }),
          testProposal({ id: 'p-3', state: 'rejected' }),
          testProposal({ id: 'p-4', state: 'launched' })
        ]
      }
    ])
    expect(cards.map((card) => card.id)).toEqual([`proposal:${experiment.id}:p-1`])
    expect(cards[0]?.at).toBe(AT)
    expect(cards[0]?.data.experiment).toBe(experiment)
  })

  it('turns a pending proposal that carries a placement into a placement card', () => {
    const experiment = testExperiment()
    const placement = testPlacement()
    const cards = proposalCards([
      {
        experiment,
        proposals: [
          testProposal({ id: 'p-1' }),
          testProposal({ id: 'p-2', placement }),
          testProposal({ id: 'p-3', placement: null }),
          testProposal({ id: 'p-4', placement, state: 'approved' })
        ]
      }
    ])
    expect(cards.map((card) => [card.id, card.kind])).toEqual([
      [`proposal:${experiment.id}:p-1`, 'proposal'],
      [`placement:${experiment.id}:p-2`, 'placement'],
      [`proposal:${experiment.id}:p-3`, 'proposal']
    ])
    const placed = cards[1]
    expect(placed?.kind === 'placement' ? placed.data.placement : null).toBe(placement)
    expect(placed?.at).toBe(AT)
    expect(placed?.data.experiment).toBe(experiment)
  })

  it('turns a pending proposal that asks for a mirror into a mirror card, before its placement', () => {
    const experiment = testExperiment()
    const mirror = testMirrorRequest()
    const cards = proposalCards([
      {
        experiment,
        proposals: [
          testProposal({ id: 'p-1', mirror }),
          testProposal({ id: 'p-2', mirror, placement: testPlacement() }),
          testProposal({ id: 'p-3', mirror, state: 'rejected' }),
          testProposal({ id: 'p-4', mirror: null })
        ]
      }
    ])
    expect(cards.map((card) => [card.id, card.kind])).toEqual([
      [`mirror:${experiment.id}:p-1`, 'mirror'],
      [`mirror:${experiment.id}:p-2`, 'mirror'],
      [`proposal:${experiment.id}:p-4`, 'proposal']
    ])
    const asked = cards[0]
    expect(asked?.kind === 'mirror' ? asked.data.request : null).toBe(mirror)
    expect(asked?.at).toBe(AT)
  })

  it('tells two Experiments’ proposals of the same id apart', () => {
    const other = testExperiment({ id: '22222222-2222-4222-8222-222222222222' })
    const cards = proposalCards([
      { experiment: testExperiment(), proposals: [testProposal()] },
      { experiment: other, proposals: [testProposal()] }
    ])
    expect(new Set(cards.map((card) => card.id)).size).toBe(2)
  })
})

describe('claim cards', () => {
  const seen = (id: string): number => (id.includes('c3') ? 111 : 222)

  it('keeps claims that no longer match their Run and stamps them with when they were first seen', () => {
    const audit = {
      exists: true,
      summary: { total: 3, verified: 1, mismatch: 1, missingEvidence: 1, stale: 0 },
      claims: [
        testClaim({ id: 'c3' }),
        testClaim({ id: 'c4', status: 'verified' }),
        testClaim({ id: 'c5', status: 'missing-evidence' })
      ]
    }
    const cards = claimCards(audit, seen)
    expect(cards).toHaveLength(1)
    expect(cards[0]?.at).toBe(111)
    expect(cards[0]?.data.claim.id).toBe('c3')
  })

  it('asks again about the same claim once its Run moves again', () => {
    const moved = testClaim({
      evidence: [{ ...testClaim().evidence[0]!, currentValue: 0.9 }]
    })
    const first = claimCards({ exists: true, summary: summary(), claims: [testClaim()] }, seen)
    const second = claimCards({ exists: true, summary: summary(), claims: [moved] }, seen)
    expect(first[0]?.id).not.toBe(second[0]?.id)
  })

  it('has no cards before the paper has an audit', () => {
    expect(claimCards(null, seen)).toEqual([])
  })
})

function summary() {
  return { total: 1, verified: 0, mismatch: 1, missingEvidence: 0, stale: 0 }
}

describe('unbacked number card', () => {
  const unbacked = [
    { file: 'paper/main.tex', line: 40, text: '91.2', context: 'reaches 91.2 on val' },
    { file: 'paper/main.tex', line: 52, text: '3.4', context: 'a 3.4 point gain' }
  ]

  it('is one card for all the numbers, since they are one question', () => {
    const cards = unbackedCards({ files: [], numbers: 9, backed: 7, unbacked }, () => 7)
    expect(cards).toHaveLength(1)
    expect(cards[0]?.data.numbers).toHaveLength(2)
    expect(cards[0]?.at).toBe(7)
  })

  it('asks again when the set of numbers changes', () => {
    const first = unbackedCards({ files: [], numbers: 9, backed: 7, unbacked }, () => 7)
    const second = unbackedCards(
      { files: [], numbers: 9, backed: 8, unbacked: unbacked.slice(0, 1) },
      () => 7
    )
    expect(first[0]?.id).not.toBe(second[0]?.id)
  })

  it('has no card when every number is backed', () => {
    expect(unbackedCards({ files: [], numbers: 3, backed: 3, unbacked: [] }, () => 1)).toEqual([])
    expect(unbackedCards(null, () => 1)).toEqual([])
  })
})

describe('figure cards', () => {
  it('shows a finished turn of this chat that changed the figure and was not yet kept', () => {
    const cards = figureCards({ fig: testFigureEntry() }, 'chat-1')
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({
      id: 'figure:7',
      at: AT,
      data: { request: 'Make the arrows orthogonal', changes: 3 }
    })
  })

  it('leaves out other chats’ turns, running turns, kept turns and turns that changed nothing', () => {
    expect(figureCards({ fig: testFigureEntry() }, 'chat-2')).toEqual([])
    expect(figureCards({ fig: testFigureEntry({ phase: 'drawing' }) }, 'chat-1')).toEqual([])
    expect(figureCards({ fig: testFigureEntry({}, true) }, 'chat-1')).toEqual([])
    expect(
      figureCards(
        { fig: testFigureEntry({ diff: { added: [], changed: [], removed: [] } }) },
        'chat-1'
      )
    ).toEqual([])
    expect(figureCards({ fig: testFigureEntry({ diff: null }) }, 'chat-1')).toEqual([])
    // Nothing to put back to: Undo would have no version, so the turn is not offered.
    expect(figureCards({ fig: testFigureEntry({ beforeText: null }) }, 'chat-1')).toEqual([])
  })
})

describe('rebuttal cards', () => {
  it('shows agent text waiting for a reply, with the reply as it stands now', () => {
    const cards = rebuttalCards(
      testRebuttal({
        proposals: [testReplyProposal(), testReplyProposal({ id: 'rp-2', applied: true })]
      })
    )
    expect(cards.map((card) => card.id)).toEqual(['rebuttal-reply:iclr-2027:rp-1'])
    const [card] = cards
    expect(card?.kind === 'rebuttal-reply' ? card.data.current : null).toBe('Our current reply.')
  })

  it('shows manuscript changes that wait for approval, not decided ones', () => {
    const cards = rebuttalCards(
      testRebuttal({
        paperChanges: [
          testPaperChange(),
          testPaperChange({ id: 'pc-2', status: 'applied' }),
          testPaperChange({ id: 'pc-3', status: 'rejected' })
        ]
      })
    )
    expect(cards.map((card) => card.id)).toEqual(['rebuttal-change:iclr-2027:pc-1'])
  })

  it('shows nothing while the rebuttal’s files do not validate or none is open', () => {
    expect(
      rebuttalCards(
        testRebuttal({ proposals: [testReplyProposal()], issues: ['points.json: bad'] })
      )
    ).toEqual([])
    expect(rebuttalCards(null)).toEqual([])
  })
})

describe('skeleton cards', () => {
  it('shows a draft the person has not confirmed, and asks again when it is rewritten', () => {
    const draft = skeletonCards([testSkeleton()])
    const rewritten = skeletonCards([testSkeleton({ updatedAt: '2026-12-14T08:30:00.000Z' })])
    expect(draft).toHaveLength(1)
    expect(draft[0]?.at).toBe(Date.parse('2026-12-14T08:00:00.000Z'))
    expect(draft[0]?.id).not.toBe(rewritten[0]?.id)
  })

  it("leaves out the agent's own plan and a skeleton from before the review flag", () => {
    expect(skeletonCards([testSkeleton({ review: false })])).toEqual([])
  })

  it('leaves out a confirmed skeleton', () => {
    expect(skeletonCards([testSkeleton({ status: 'confirmed' })])).toEqual([])
  })
})

describe('watch cards', () => {
  const here = { sessionId: 'chat-1', openSessionIds: new Set(['chat-1']), adoptsOrphans: false }

  it('shows a wake-up Aster gave up on, to the chat that was to be woken', () => {
    const failed = watchCards([testWatch('failed')], here)
    const expired = watchCards([testWatch('expired')], here)
    expect(failed).toHaveLength(1)
    expect(failed[0]).toMatchObject({
      kind: 'watch',
      at: Date.parse('2026-12-14T08:30:00.000Z'),
      data: { condition: 'failed', reason: 'The chat refused it' }
    })
    expect(expired).toHaveLength(1)
  })

  it('leaves out wake-ups that arrived, are still being tried, or had no one to wake', () => {
    for (const state of ['delivered', 'pending', 'no-owner'] as const) {
      expect(watchCards([testWatch(state)], here)).toEqual([])
    }
  })

  it('leaves another chat’s watch to that chat', () => {
    const watch = testWatch('failed', { owner: 'chat chat-2' })
    expect(watchCards([watch], { ...here, openSessionIds: new Set(['chat-1', 'chat-2']) })).toEqual(
      []
    )
    expect(watchCards([testWatch('failed', { owner: 'terminal term_1' })], here)).toEqual([])
  })

  it('lets the project’s own chat show the failure of a chat that is gone', () => {
    const watch = testWatch('failed', { owner: 'chat chat-9' })
    expect(watchCards([watch], here)).toEqual([])
    expect(watchCards([watch], { ...here, adoptsOrphans: true })).toHaveLength(1)
    // A chat that is still open shows its own.
    expect(
      watchCards([watch], {
        ...here,
        adoptsOrphans: true,
        openSessionIds: new Set(['chat-1', 'chat-9'])
      })
    ).toEqual([])
  })
})

describe('results kept for a closed chat', () => {
  const here = { sessionId: 'chat-1', openSessionIds: new Set(['chat-1']), adoptsOrphans: true }
  const sweep = { id: 's-ablation1', until: ['all-exit' as const], size: 2 }
  function parkedJob(id: string, extra: Parameters<typeof testWatch>[1] = {}) {
    return testWatch('parked', {
      id,
      kind: 'job',
      run: `job ${id}`,
      owner: 'chat chat-closed',
      ownerName: 'Method section',
      ...extra
    })
  }

  it('makes one card per closed chat, however many jobs and sweeps it waited on', () => {
    const watches = [
      parkedJob('w-job1501', { sweep }),
      parkedJob('w-job1502', { sweep }),
      parkedJob('w-job1700')
    ]
    const cards = watchParkedCards(watches, here)
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({
      kind: 'watch-parked',
      data: { owner: 'chat-closed', ownerName: 'Method section', jobs: 3, runs: 0 }
    })
    // Not one card per job as well.
    expect(watchCards(watches, here)).toEqual([])
    // More results join: the card asks again.
    const more = watchParkedCards([...watches, parkedJob('w-job1701')], here)
    expect(more[0].id).not.toBe(cards[0].id)
    expect(more[0].data.jobs).toBe(4)
  })

  it('shows in the project’s own chat, or in the closed chat once it is open again', () => {
    const watch = parkedJob('w-job1501')
    expect(watchParkedCards([watch], { ...here, adoptsOrphans: false })).toEqual([])
    expect(
      watchParkedCards([watch], { ...here, sessionId: 'chat-closed', adoptsOrphans: false })
    ).toHaveLength(1)
  })

  it('does not turn an expired kept result into a card per job', () => {
    const expired = testWatch('expired', { owner: 'chat chat-closed' })
    const [event] = expired.fired
    const history = {
      ...expired,
      fired: [
        {
          ...event,
          delivery: {
            ...event.delivery,
            parked: {
              reason: 'owner-closed' as const,
              at: event.firedAt,
              notifiedAt: event.firedAt
            }
          }
        }
      ]
    }
    expect(watchCards([history], here)).toEqual([])
    expect(watchParkedCards([history], here)).toEqual([])
  })

  it('leaves out wake-ups that are not parked', () => {
    expect(watchParkedCards([testWatch('failed', { owner: 'chat chat-closed' })], here)).toEqual([])
  })
})

describe('which cards a chat shows', () => {
  it('shows all of them in the project’s own chat, which takes failures of chats that are gone', () => {
    const scope = researchChatCardScopeForHome({ kind: 'workbench' })
    expect([...scope.kinds].toSorted()).toEqual(
      [
        'claim',
        'figure',
        'memory',
        'mirror',
        'placement',
        'proposal',
        'rebuttal-change',
        'rebuttal-reply',
        'skeleton',
        'unbacked',
        'watch',
        'watch-parked',
        'graph',
        'graph-node'
      ].toSorted()
    )
    expect(scope.adoptsOrphanWatches).toBe(true)
  })

  it('shows a page’s chat what that page decides, and its own watches and graphs', () => {
    const own = ['graph', 'graph-node', 'watch', 'watch-parked']
    expect([...researchChatCardScopeForHome({ kind: 'figures' }).kinds].toSorted()).toEqual(
      ['figure', ...own].toSorted()
    )
    expect(
      [...researchChatCardScopeForHome({ kind: 'writing', experimentId: null }).kinds].toSorted()
    ).toEqual(['claim', 'skeleton', 'unbacked', ...own].toSorted())
    expect([...researchChatCardScopeForHome({ kind: 'rebuttal' }).kinds].toSorted()).toEqual(
      ['rebuttal-change', 'rebuttal-reply', ...own].toSorted()
    )
    expect([...researchChatCardScopeForHome({ kind: 'library' }).kinds].toSorted()).toEqual(
      own.toSorted()
    )
  })

  it('limits an Experiment’s chat to that Experiment’s proposals', () => {
    const scope = researchChatCardScopeForHome({ kind: 'experiment', experimentId: 'exp-1' })
    expect(scope.experimentId).toBe('exp-1')
    expect(scope.kinds.has('proposal')).toBe(true)
    expect(scope.kinds.has('placement')).toBe(true)
    expect(scope.kinds.has('mirror')).toBe(true)
    expect(scope.kinds.has('memory')).toBe(true)
    expect(scope.kinds.has('claim')).toBe(false)
    expect(scope.adoptsOrphanWatches).toBe(false)
  })
})
