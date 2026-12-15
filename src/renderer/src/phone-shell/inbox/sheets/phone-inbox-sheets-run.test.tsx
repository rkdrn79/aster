// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testPlacement } from '@/features/research/chat-cards/research-chat-card.test-support'
import { fixtureItem, staleDecisionError } from '../phone-inbox-fixtures'
import { usePhoneNavigation } from '../../phone-navigation-store'
import { usePhoneInboxSheet } from '../phone-inbox-sheet-store'
import {
  entryOf,
  lastCall,
  proposalRecord,
  serverWith,
  SheetHarness
} from './phone-inbox-sheet.test-support'

const hosts = vi.hoisted(() => ({
  listPairedHosts: vi.fn(),
  switchActivePairedHost: vi.fn()
}))
vi.mock('@/web/web-paired-hosts', () => hosts)

const WORKTREE = 'id:repo-1::/work/lora'
const decided = (state: 'approved' | 'rejected') => () => ({
  proposal: proposalRecord({ state })
})

beforeEach(() => {
  hosts.listPairedHosts.mockReset()
  hosts.switchActivePairedHost.mockReset()
  hosts.listPairedHosts.mockReturnValue([
    { id: 'vega', name: 'VEGA', endpoint: null, active: true },
    { id: 'beta', name: 'Beta', endpoint: null, active: false }
  ])
  usePhoneInboxSheet.setState({ open: null, pending: null })
  usePhoneNavigation.setState({
    tab: 'inbox',
    stacks: { home: [], inbox: [], agents: [], runs: [], files: [] }
  })
})
afterEach(cleanup)

describe('the proposal sheet', () => {
  const item = fixtureItem('proposal')

  it("reads the proposal from the item's server and shows why, what it runs and the basis", async () => {
    const api = serverWith({
      'researchProposals.list': () => ({ proposals: [proposalRecord()], unreadable: [] })
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(
      await screen.findByText('The first seed landed far from the other two.')
    ).toBeInTheDocument()
    expect(screen.getByText(/python train.py --seed 2/)).toBeInTheDocument()
    expect(screen.getByText('finding-1, lora-rank/run-1')).toBeInTheDocument()
    expect(lastCall(api)).toEqual({
      hostId: 'vega',
      method: 'researchProposals.list',
      params: { worktree: WORKTREE, experiment: 'lora-rank', state: 'all' }
    })
  })

  it('approves with the note, bound to the hash the phone listed', async () => {
    const api = serverWith({
      'researchProposals.list': () => ({ proposals: [proposalRecord()], unreadable: [] }),
      'researchProposals.decide': decided('approved')
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    fireEvent.change(await screen.findByLabelText('Note for the agent'), {
      target: { value: 'go ahead' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(screen.getByRole('status', { hidden: true })).toBeDefined())
    await waitFor(() =>
      expect(document.querySelector('output')).toHaveAttribute('data-phase', 'done')
    )
    expect(lastCall(api)).toEqual({
      hostId: 'vega',
      method: 'researchProposals.decide',
      params: {
        worktree: WORKTREE,
        experiment: 'lora-rank',
        id: 'proposal-3',
        decision: 'approved',
        note: 'go ahead',
        expectedHash: item.contentHash
      }
    })
    expect(document.querySelector('output')).toHaveTextContent('Approved “Rerun with seed 2”')
  })

  it('rejects without a note as null', async () => {
    const api = serverWith({
      'researchProposals.list': () => ({ proposals: [proposalRecord()], unreadable: [] }),
      'researchProposals.decide': decided('rejected')
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }))
    await waitFor(() =>
      expect(document.querySelector('output')).toHaveAttribute('data-phase', 'done')
    )
    expect(lastCall(api)?.params).toMatchObject({ decision: 'rejected', note: null })
  })

  it('says "This changed since you opened it" when the server refuses a stale decision', async () => {
    const api = serverWith({
      'researchProposals.list': () => ({ proposals: [proposalRecord()], unreadable: [] }),
      'researchProposals.decide': () => {
        throw staleDecisionError()
      }
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    expect(await screen.findByText('This changed since you opened it')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  })

  it('offers no answer for a proposal that was decided elsewhere', async () => {
    const api = serverWith({
      'researchProposals.list': () => ({
        proposals: [proposalRecord({ state: 'rejected' })],
        unreadable: []
      })
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(await screen.findByText(/already rejected somewhere else/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })

  it('says the server is not connected instead of showing a proposal', async () => {
    const api = serverWith({}, { offline: true })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(await screen.findByText(/Server not connected/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })
})

describe('the placement sheet', () => {
  const item = fixtureItem('placement')
  const placed = () =>
    proposalRecord({
      id: 'proposal-4',
      title: 'Train rank 16 on Beta',
      placement: testPlacement()
    })

  it('compares the servers, names what ships and answers Approve bound to the hash', async () => {
    const api = serverWith({
      'researchProposals.list': () => ({ proposals: [placed()], unreadable: [] }),
      'researchProposals.decide': () => ({ proposal: { ...placed(), state: 'approved' } })
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(await screen.findByText('ALPHA')).toBeInTheDocument()
    expect(screen.getByText('0/8 GPUs free · 5 pending · ~3h wait')).toBeInTheDocument()
    expect(screen.getByText('4/8 GPUs free · 0 pending · starts now')).toBeInTheDocument()
    expect(screen.getByText('not reachable')).toBeInTheDocument()
    expect(screen.getByText('commit abc1234, clean')).toBeInTheDocument()
    expect(screen.getByText(/imagenet missing/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() =>
      expect(document.querySelector('output')).toHaveAttribute('data-phase', 'done')
    )
    expect(lastCall(api)).toMatchObject({
      method: 'researchProposals.decide',
      params: {
        worktree: WORKTREE,
        experiment: 'lora-rank',
        id: 'proposal-4',
        decision: 'approved',
        expectedHash: item.contentHash
      }
    })
    expect(document.querySelector('output')).toHaveTextContent(
      'Approved running “Train rank 16 on Beta” on Beta'
    )
  })

  it('declines', async () => {
    const api = serverWith({
      'researchProposals.list': () => ({ proposals: [placed()], unreadable: [] }),
      'researchProposals.decide': () => ({ proposal: { ...placed(), state: 'rejected' } })
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }))
    await waitFor(() =>
      expect(document.querySelector('output')).toHaveAttribute('data-phase', 'done')
    )
    expect(lastCall(api)?.params).toMatchObject({ decision: 'rejected' })
  })
})

describe('the plan sheet', () => {
  const item = fixtureItem('plan')
  const plans = (revision = 2) => ({
    directory: '',
    plans: [
      {
        id: 'main-grid',
        title: 'Main grid',
        status: 'submitted',
        revision,
        updatedAt: null,
        path: ''
      }
    ]
  })

  it('takes the person to the Plan screen on the server the phone drives', async () => {
    const api = serverWith({
      'researchPlans.list': () => plans(),
      'researchPlans.overview': () => {
        throw new Error('no overview')
      }
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(await screen.findByText('Main grid · revision 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Review plan' }))
    expect(usePhoneNavigation.getState().stacks.inbox).toEqual([
      expect.objectContaining({ kind: 'plan', plan: 'main-grid', worktreeId: item.worktreeId })
    ])
  })

  it('switches to the server a plan is on when the phone drives another', async () => {
    const api = serverWith(
      { 'researchPlans.list': () => plans(), 'researchPlans.overview': () => ({}) },
      { hostId: 'beta', name: 'Beta' }
    )
    render(<SheetHarness entry={entryOf(item, 'beta', 'Beta')} api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Switch to Beta to review' }))
    expect(hosts.switchActivePairedHost).toHaveBeenCalledWith('beta', expect.any(Function))
  })

  it('treats a plan of a newer revision as changed and offers Reload, not a review', async () => {
    const api = serverWith({
      'researchPlans.list': () => plans(3),
      'researchPlans.overview': () => ({})
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(await screen.findByText('This changed since you opened it')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Review plan' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  })
})
