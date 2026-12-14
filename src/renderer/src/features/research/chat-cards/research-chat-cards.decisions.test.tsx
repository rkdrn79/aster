// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dismissFigureTurnBar, figureTurnKey, useFigureTurn } from '../research-figure-turn'
import { ResearchChatClaimCard, ResearchChatUnbackedCard } from './research-chat-card-claims'
import { ResearchChatFigureCard } from './research-chat-card-figure'
import { ResearchChatPlacementCard } from './research-chat-card-placement'
import { ResearchChatProposalCard } from './research-chat-card-proposal'
import {
  ResearchChatRebuttalChangeCard,
  ResearchChatRebuttalReplyCard
} from './research-chat-card-rebuttal'
import { ResearchChatSkeletonCard } from './research-chat-card-skeleton'
import { ResearchChatWatchCard } from './research-chat-card-watch'
import {
  AT,
  TEST_CHAT,
  TEST_FIGURE_TARGET,
  testClaim,
  testExperiment,
  testFigureEntry,
  testPaperChange,
  testPlacement,
  testProposal,
  testReplyProposal,
  testSkeleton,
  testWatch
} from './research-chat-card.test-support'

// The calls the pages make to write a decision. A card must reach each of them with the page's
// arguments and, once it went through, collapse itself to a receipt.
const harness = vi.hoisted(() => ({
  updateClaimText: vi.fn<(owner: unknown, claim: unknown) => Promise<string | null>>(),
  sendMessageToAgent: vi.fn(),
  deliverProposalDecision: vi.fn(),
  undoFigureTurn: vi.fn<(target: unknown) => Promise<void>>(),
  acceptRebuttalProposal: vi.fn<(owner: unknown, id: string) => Promise<void>>(),
  discardRebuttalProposal: vi.fn<(owner: unknown, id: string) => Promise<void>>(),
  approveRebuttalPaperChange: vi.fn<(owner: unknown, id: string) => Promise<void>>(),
  rejectRebuttalPaperChange: vi.fn<(owner: unknown, id: string) => Promise<void>>()
}))
vi.mock('../research-claims-apply', () => ({ updateClaimText: harness.updateClaimText }))
vi.mock('@/lib/agent-message-send', () => ({ sendMessageToAgent: harness.sendMessageToAgent }))
vi.mock('../research-proposal-delivery', () => ({
  deliverProposalDecision: harness.deliverProposalDecision,
  sendApprovedProposalToExperimentChat: vi.fn()
}))
vi.mock('../research-figure-agent-actions', () => ({ undoFigureTurn: harness.undoFigureTurn }))
vi.mock('../research-rebuttal-reply-mutations', () => ({
  acceptRebuttalProposal: harness.acceptRebuttalProposal,
  discardRebuttalProposal: harness.discardRebuttalProposal
}))
vi.mock('../research-rebuttal-paper-changes', () => ({
  approveRebuttalPaperChange: harness.approveRebuttalPaperChange,
  rejectRebuttalPaperChange: harness.rejectRebuttalPaperChange
}))

const api = {
  researchProposals: { decide: vi.fn() },
  researchHarness: { writingSkeletonSet: vi.fn(), writingSkeletonConfirm: vi.fn() }
}

beforeEach(() => {
  vi.clearAllMocks()
  Reflect.set(window, 'api', api)
  harness.sendMessageToAgent.mockResolvedValue({ status: 'sent' })
  harness.deliverProposalDecision.mockResolvedValue({ state: 'sent', to: 'Claude Code' })
  useFigureTurn.setState({ figures: {}, workingSessions: {} })
})
afterEach(cleanup)

function click(name: string | RegExp): void {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe('proposal card', () => {
  const experiment = testExperiment()
  const card = {
    id: 'proposal:e:p-1',
    kind: 'proposal' as const,
    at: AT,
    data: { proposal: testProposal(), experiment }
  }

  it('approves through the call the Experiment page makes, tells the agent, and collapses', async () => {
    const approved = testProposal({
      state: 'approved',
      decision: { decision: 'approved', note: null, by: 'user', at: '2026-12-14T09:05:00.000Z' }
    })
    api.researchProposals.decide.mockResolvedValue({ proposal: approved })
    const decided = vi.fn()
    render(<ResearchChatProposalCard card={card} chat={TEST_CHAT} decided={decided} />)
    expect(screen.getByText('Rerun with seed 2')).toBeInTheDocument()
    expect(screen.getByText('Run proposal')).toBeInTheDocument()
    click('Approve')
    await waitFor(() => expect(decided).toHaveBeenCalledWith('Approved “Rerun with seed 2”'))
    expect(api.researchProposals.decide).toHaveBeenCalledWith({
      workspacePath: '/proj',
      experiment: 'lora-r16',
      id: 'p-1',
      decision: 'approved',
      note: null
    })
    expect(harness.deliverProposalDecision).toHaveBeenCalledWith(experiment, approved)
  })

  it('rejects with the reason the person gave', async () => {
    const rejected = testProposal({
      state: 'rejected',
      decision: {
        decision: 'rejected',
        note: 'seed 2 is cherry-picking',
        by: 'user',
        at: '2026-12-14T09:05:00.000Z'
      }
    })
    api.researchProposals.decide.mockResolvedValue({ proposal: rejected })
    const decided = vi.fn()
    render(<ResearchChatProposalCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Reject')
    fireEvent.change(await screen.findByLabelText('Reason for rejecting Rerun with seed 2'), {
      target: { value: 'seed 2 is cherry-picking' }
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Reject' }).at(-1)!)
    await waitFor(() => expect(decided).toHaveBeenCalledWith('Rejected “Rerun with seed 2”'))
    expect(api.researchProposals.decide).toHaveBeenCalledWith(
      expect.objectContaining({ decision: 'rejected', note: 'seed 2 is cherry-picking' })
    )
  })

  it('stays a card, with the error, when the decision is not recorded', async () => {
    api.researchProposals.decide.mockRejectedValue(new Error('proposals.jsonl is locked'))
    const decided = vi.fn()
    render(<ResearchChatProposalCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Approve')
    expect(await screen.findByRole('alert')).toHaveTextContent('proposals.jsonl is locked')
    expect(decided).not.toHaveBeenCalled()
  })
})

describe('placement card', () => {
  const experiment = testExperiment()
  const proposal = testProposal({
    title: 'Rerun with seed 2',
    command: 'run exec --on Beta --gpus 2 --time 4:00:00 -- python train.py --seed 2'
  })
  function placementCard(overrides: Parameters<typeof testPlacement>[0] = {}) {
    const placement = testPlacement(overrides)
    return {
      id: 'placement:e:p-1',
      kind: 'placement' as const,
      at: AT,
      data: { proposal: { ...proposal, placement }, experiment, placement }
    }
  }

  it('asks where the Run goes, why it needs a decision, and what ships', () => {
    render(<ResearchChatPlacementCard card={placementCard()} chat={TEST_CHAT} decided={vi.fn()} />)
    expect(screen.getByText('Run placement')).toBeInTheDocument()
    expect(screen.getByText('Run “Rerun with seed 2” on Beta?')).toBeInTheDocument()
    expect(
      screen.getByText('Needs your decision: 2 GPUs (limit 1) · 4 h (limit 2 h)')
    ).toBeInTheDocument()
    expect(screen.getByText('commit abc1234, clean')).toBeInTheDocument()
    expect(screen.getByText('cifar10 present')).toBeInTheDocument()
    expect(screen.getByText('imagenet missing')).toBeInTheDocument()
    expect(screen.getByText(/run exec --on Beta --gpus 2/)).toBeInTheDocument()
  })

  it('compares the servers, marks the chosen one and mutes one that cannot be reached', () => {
    render(<ResearchChatPlacementCard card={placementCard()} chat={TEST_CHAT} decided={vi.fn()} />)
    const rows = within(screen.getByRole('list', { name: 'Servers compared' })).getAllByRole(
      'listitem'
    )
    expect(rows.map((row) => row.textContent)).toEqual([
      'ALPHAcurrent0/8 GPUs free · 5 pending · ~3 h wait',
      'Chosen serverBeta4/8 GPUs free · 0 pending · starts now',
      'GAMMAnot reachable'
    ])
    expect(rows.map((row) => row.hasAttribute('data-chosen'))).toEqual([false, true, false])
    expect(rows[2]).toHaveClass('text-muted-foreground')
    expect(rows[1]).not.toHaveClass('text-muted-foreground')
  })

  it('says the uncommitted changes ship as a patch, and leaves out what the Run has none of', () => {
    render(
      <ResearchChatPlacementCard
        card={placementCard({ dirty: true, reasons: [], data: [] })}
        chat={TEST_CHAT}
        decided={vi.fn()}
      />
    )
    expect(
      screen.getByText('commit abc1234 + uncommitted changes shipped as a patch')
    ).toBeInTheDocument()
    expect(screen.queryByText(/Needs your decision/)).toBeNull()
    expect(screen.queryByText('Data')).toBeNull()
  })

  it('approves through the call the Experiment page makes, tells the agent, and collapses', async () => {
    const approved = testProposal({
      state: 'approved',
      decision: { decision: 'approved', note: null, by: 'user', at: '2026-12-14T09:05:00.000Z' }
    })
    api.researchProposals.decide.mockResolvedValue({ proposal: approved })
    const decided = vi.fn()
    render(<ResearchChatPlacementCard card={placementCard()} chat={TEST_CHAT} decided={decided} />)
    click('Approve')
    await waitFor(() =>
      expect(decided).toHaveBeenCalledWith('Approved running “Rerun with seed 2” on Beta')
    )
    expect(api.researchProposals.decide).toHaveBeenCalledWith({
      workspacePath: '/proj',
      experiment: 'lora-r16',
      id: 'p-1',
      decision: 'approved',
      note: null
    })
    expect(harness.deliverProposalDecision).toHaveBeenCalledWith(experiment, approved)
  })

  it('declines the same way, and the receipt says so', async () => {
    const declined = testProposal({
      state: 'rejected',
      decision: { decision: 'rejected', note: null, by: 'user', at: '2026-12-14T09:05:00.000Z' }
    })
    api.researchProposals.decide.mockResolvedValue({ proposal: declined })
    const decided = vi.fn()
    render(<ResearchChatPlacementCard card={placementCard()} chat={TEST_CHAT} decided={decided} />)
    click('Decline')
    await waitFor(() =>
      expect(decided).toHaveBeenCalledWith('Declined running “Rerun with seed 2” on Beta')
    )
    expect(api.researchProposals.decide).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p-1', decision: 'rejected', note: null })
    )
    expect(harness.deliverProposalDecision).toHaveBeenCalledWith(experiment, declined)
  })

  it('stays a card, with the error, when the decision is not recorded', async () => {
    api.researchProposals.decide.mockRejectedValue(new Error('proposals.jsonl is locked'))
    const decided = vi.fn()
    render(<ResearchChatPlacementCard card={placementCard()} chat={TEST_CHAT} decided={decided} />)
    click('Approve')
    expect(await screen.findByRole('alert')).toHaveTextContent('proposals.jsonl is locked')
    expect(decided).not.toHaveBeenCalled()
  })
})

describe('claim cards', () => {
  const card = {
    id: 'claim:c3',
    kind: 'claim' as const,
    at: AT,
    data: { claim: testClaim() }
  }

  it('writes the Run’s value into the paper with the page’s own update, then collapses', async () => {
    harness.updateClaimText.mockResolvedValue(null)
    const decided = vi.fn()
    render(<ResearchChatClaimCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Update text to 84.1%')
    await waitFor(() => expect(decided).toHaveBeenCalledWith('Wrote 84.1% into the paper'))
    expect(harness.updateClaimText).toHaveBeenCalledWith(TEST_CHAT, card.data.claim)
  })

  it('keeps the card and says why when the paper cannot be updated', async () => {
    harness.updateClaimText.mockResolvedValue('Save your edits to paper/main.tex first')
    const decided = vi.fn()
    render(<ResearchChatClaimCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Update text to 84.1%')
    expect(await screen.findByRole('alert')).toHaveTextContent('Save your edits')
    expect(decided).not.toHaveBeenCalled()
  })

  it('asks this chat’s agent to fix the sentence', async () => {
    const decided = vi.fn()
    render(<ResearchChatClaimCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Ask the agent')
    await waitFor(() => expect(decided).toHaveBeenCalled())
    const [call] = harness.sendMessageToAgent.mock.calls[0] ?? []
    expect(call).toMatchObject({
      worktreeId: 'wt-1',
      target: { kind: 'structured-session', sessionId: 'chat-1' }
    })
    expect(call.prompt).toContain('LoRA rank 16 reaches 83.0% accuracy.')
    expect(call.prompt).toContain('paper/main.tex, line 12')
  })

  it('offers only the question when the claim has no value to write in', () => {
    const noUpdate = { ...card, data: { claim: testClaim({ evidence: [], location: null }) } }
    render(<ResearchChatClaimCard card={noUpdate} chat={TEST_CHAT} decided={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Update text/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Ask the agent' })).toBeInTheDocument()
  })

  it('does not collapse when the chat does not take the question', async () => {
    harness.sendMessageToAgent.mockResolvedValue({ status: 'not-ready' })
    const decided = vi.fn()
    render(<ResearchChatClaimCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Ask the agent')
    expect(await screen.findByRole('alert')).toHaveTextContent('still starting')
    expect(decided).not.toHaveBeenCalled()
  })
})

describe('unbacked numbers card', () => {
  const numbers = Array.from({ length: 7 }, (_, index) => ({
    file: 'paper/main.tex',
    line: 40 + index,
    text: `9${index}.2`,
    context: `result ${index}`
  }))
  const card = { id: 'unbacked:x', kind: 'unbacked' as const, at: AT, data: { numbers } }

  it('lists a few of the numbers and says how many more there are', () => {
    render(<ResearchChatUnbackedCard card={card} chat={TEST_CHAT} decided={vi.fn()} />)
    expect(
      screen.getByText('7 result numbers in the paper are not tied to a Run')
    ).toBeInTheDocument()
    expect(screen.getByText('90.2')).toBeInTheDocument()
    expect(screen.queryByText('96.2')).toBeNull()
    expect(screen.getByText('and 2 more')).toBeInTheDocument()
  })

  it('asks the agent to back them, naming each place', async () => {
    const decided = vi.fn()
    render(<ResearchChatUnbackedCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Ask the agent to back them')
    await waitFor(() =>
      expect(decided).toHaveBeenCalledWith('Asked the agent to back 7 numbers in the paper')
    )
    expect(harness.sendMessageToAgent.mock.calls[0]?.[0].prompt).toContain('paper/main.tex:40')
  })

  it('leaves them for now without telling the agent', () => {
    const decided = vi.fn()
    render(<ResearchChatUnbackedCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Not now')
    expect(decided).toHaveBeenCalledWith('Left 7 numbers in the paper without a claim')
    expect(harness.sendMessageToAgent).not.toHaveBeenCalled()
  })
})

describe('figure card', () => {
  const card = {
    id: 'figure:7',
    kind: 'figure' as const,
    at: AT,
    data: { target: TEST_FIGURE_TARGET, request: 'Make the arrows orthogonal', changes: 3 }
  }

  function seedTurn(): void {
    useFigureTurn.setState({ figures: { [figureTurnKey(TEST_FIGURE_TARGET)]: testFigureEntry() } })
  }

  it('keeps the changes the way the canvas’s Keep does', () => {
    seedTurn()
    const decided = vi.fn()
    render(<ResearchChatFigureCard card={card} chat={TEST_CHAT} decided={decided} />)
    expect(screen.getByText('The agent changed 3 elements of fig-main')).toBeInTheDocument()
    click('Keep')
    expect(decided).toHaveBeenCalledWith('Kept the agent’s changes to fig-main')
    expect(useFigureTurn.getState().figures[figureTurnKey(TEST_FIGURE_TARGET)]?.barDismissed).toBe(
      true
    )
  })

  it('undoes through the canvas’s own Undo, and collapses once the turn is put back', async () => {
    seedTurn()
    harness.undoFigureTurn.mockImplementation(async (target) => {
      expect(target).toBe(TEST_FIGURE_TARGET)
      dismissFigureTurnBar(TEST_FIGURE_TARGET)
    })
    const decided = vi.fn()
    render(<ResearchChatFigureCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Undo')
    await waitFor(() =>
      expect(decided).toHaveBeenCalledWith('Undid the agent’s changes to fig-main')
    )
  })

  it('stays a card when the undo did not go through', async () => {
    seedTurn()
    harness.undoFigureTurn.mockResolvedValue(undefined)
    const decided = vi.fn()
    render(<ResearchChatFigureCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Undo')
    await waitFor(() => expect(harness.undoFigureTurn).toHaveBeenCalledOnce())
    expect(decided).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Keep' })).toBeEnabled()
  })
})

describe('rebuttal cards', () => {
  const owner = { hostId: 'local', workspaceId: 'wt-1', workspacePath: '/proj' }

  it('takes agent text into the reply with the Rebuttal page’s accept', async () => {
    harness.acceptRebuttalProposal.mockResolvedValue(undefined)
    const decided = vi.fn()
    const card = {
      id: 'rebuttal-reply:iclr:rp-1',
      kind: 'rebuttal-reply' as const,
      at: AT,
      data: { proposal: testReplyProposal(), current: 'Our current reply.', slug: 'iclr' }
    }
    render(<ResearchChatRebuttalReplyCard card={card} chat={TEST_CHAT} decided={decided} />)
    expect(screen.getByText('Rebuttal reply')).toBeInTheDocument()
    click('Accept')
    await waitFor(() =>
      expect(decided).toHaveBeenCalledWith('Took the suggested change into reply C1')
    )
    expect(harness.acceptRebuttalProposal).toHaveBeenCalledWith(owner, 'rp-1')
    expect(harness.discardRebuttalProposal).not.toHaveBeenCalled()
  })

  it('discards agent text with the page’s discard', async () => {
    harness.discardRebuttalProposal.mockResolvedValue(undefined)
    const decided = vi.fn()
    const card = {
      id: 'rebuttal-reply:iclr:rp-1',
      kind: 'rebuttal-reply' as const,
      at: AT,
      data: { proposal: testReplyProposal(), current: 'Our current reply.', slug: 'iclr' }
    }
    render(<ResearchChatRebuttalReplyCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Discard')
    await waitFor(() =>
      expect(decided).toHaveBeenCalledWith('Discarded the suggested change to reply C1')
    )
    expect(harness.discardRebuttalProposal).toHaveBeenCalledWith(owner, 'rp-1')
  })

  it('keeps the reply card, with the error, when the page’s write refuses', async () => {
    harness.acceptRebuttalProposal.mockRejectedValue(
      new Error('That passage is no longer in the reply')
    )
    const decided = vi.fn()
    const card = {
      id: 'rebuttal-reply:iclr:rp-1',
      kind: 'rebuttal-reply' as const,
      at: AT,
      data: { proposal: testReplyProposal(), current: 'Our current reply.', slug: 'iclr' }
    }
    render(<ResearchChatRebuttalReplyCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Accept')
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer in the reply')
    expect(decided).not.toHaveBeenCalled()
  })

  it('applies a paper change on approval and drops it on rejection', async () => {
    harness.approveRebuttalPaperChange.mockResolvedValue(undefined)
    harness.rejectRebuttalPaperChange.mockResolvedValue(undefined)
    const card = {
      id: 'rebuttal-change:iclr:pc-1',
      kind: 'rebuttal-change' as const,
      at: AT,
      data: { change: testPaperChange(), slug: 'iclr' }
    }
    const approved = vi.fn()
    const first = render(
      <ResearchChatRebuttalChangeCard card={card} chat={TEST_CHAT} decided={approved} />
    )
    click('Approve and apply')
    await waitFor(() =>
      expect(approved).toHaveBeenCalledWith('Applied a rebuttal change to paper/main.tex')
    )
    expect(harness.approveRebuttalPaperChange).toHaveBeenCalledWith(owner, 'pc-1')
    first.unmount()

    const rejected = vi.fn()
    render(<ResearchChatRebuttalChangeCard card={card} chat={TEST_CHAT} decided={rejected} />)
    click('Reject')
    await waitFor(() =>
      expect(rejected).toHaveBeenCalledWith('Rejected a rebuttal change to paper/main.tex')
    )
    expect(harness.rejectRebuttalPaperChange).toHaveBeenCalledWith(owner, 'pc-1')
  })
})

describe('skeleton card', () => {
  const card = {
    id: 'skeleton:intro',
    kind: 'skeleton' as const,
    at: AT,
    data: { skeleton: testSkeleton() }
  }

  it('saves the person’s edits, confirms, and tells this chat’s agent to draft', async () => {
    const confirmed = testSkeleton({ status: 'confirmed' })
    api.researchHarness.writingSkeletonSet.mockResolvedValue(undefined)
    api.researchHarness.writingSkeletonConfirm.mockResolvedValue(confirmed)
    const decided = vi.fn()
    render(<ResearchChatSkeletonCard card={card} chat={TEST_CHAT} decided={decided} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Gap' }), {
      target: { value: 'Streaming LLMs fail past 4k tokens (Fig. 1).' }
    })
    click('Confirm skeleton')
    await waitFor(() => expect(decided).toHaveBeenCalledWith('Confirmed the introduction skeleton'))
    expect(api.researchHarness.writingSkeletonSet).toHaveBeenCalledWith({
      workspacePath: '/proj',
      section: 'intro',
      lines: expect.objectContaining({ GAP: 'Streaming LLMs fail past 4k tokens (Fig. 1).' })
    })
    expect(api.researchHarness.writingSkeletonConfirm).toHaveBeenCalledWith({
      workspacePath: '/proj',
      section: 'intro'
    })
    const [call] = harness.sendMessageToAgent.mock.calls[0] ?? []
    expect(call).toMatchObject({ target: { kind: 'structured-session', sessionId: 'chat-1' } })
    expect(call.prompt).toContain('I confirmed the introduction skeleton')
  })

  it('records the confirmation even when the agent could not be told, and says so', async () => {
    api.researchHarness.writingSkeletonConfirm.mockResolvedValue(
      testSkeleton({ status: 'confirmed' })
    )
    harness.sendMessageToAgent.mockResolvedValue({ status: 'not-ready' })
    const decided = vi.fn()
    render(<ResearchChatSkeletonCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Confirm skeleton')
    await waitFor(() => expect(decided).toHaveBeenCalled())
    expect(decided.mock.calls[0]?.[0]).toContain('the agent was not told')
  })

  it('does not confirm a skeleton the harness refuses to confirm', async () => {
    api.researchHarness.writingSkeletonConfirm.mockRejectedValue(new Error('EVIDENCE is empty'))
    const decided = vi.fn()
    render(<ResearchChatSkeletonCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Confirm skeleton')
    expect(await screen.findByRole('alert')).toHaveTextContent('EVIDENCE is empty')
    expect(decided).not.toHaveBeenCalled()
  })

  it('hides a draft for now, which asks again once the agent rewrites it', () => {
    const decided = vi.fn()
    render(<ResearchChatSkeletonCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Hide')
    expect(decided).toHaveBeenCalledWith('Hid the introduction skeleton for now')
  })
})

describe('watch card', () => {
  const card = {
    id: 'watch:w-abc123:t',
    kind: 'watch' as const,
    at: AT,
    data: {
      watch: testWatch('failed'),
      firedAt: '2026-12-14T08:30:00.000Z',
      condition: 'failed',
      reason: 'The chat was closed'
    }
  }

  it('says which Run’s watch could not wake the agent, and why', () => {
    render(<ResearchChatWatchCard card={card} chat={TEST_CHAT} decided={vi.fn()} />)
    expect(
      screen.getByText(
        'The watch on lora-r16/seed-42 fired (if it fails), but the agent was not woken'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('The chat was closed')).toBeInTheDocument()
  })

  it('asks this chat’s agent to check the Run once', async () => {
    const decided = vi.fn()
    render(<ResearchChatWatchCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Ask the agent to check')
    await waitFor(() =>
      expect(decided).toHaveBeenCalledWith('Asked the agent to check lora-r16/seed-42')
    )
    expect(harness.sendMessageToAgent.mock.calls[0]?.[0].prompt).toContain('watch w-abc123')
  })

  it('dismisses the missed wake-up without asking anything', () => {
    const decided = vi.fn()
    render(<ResearchChatWatchCard card={card} chat={TEST_CHAT} decided={decided} />)
    click('Dismiss')
    expect(decided).toHaveBeenCalledWith('Dismissed the missed wake-up for lora-r16/seed-42')
    expect(harness.sendMessageToAgent).not.toHaveBeenCalled()
  })
})
