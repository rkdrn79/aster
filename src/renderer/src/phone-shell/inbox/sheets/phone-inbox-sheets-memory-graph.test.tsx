// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureItem } from '../phone-inbox-fixtures'
import { entryOf, lastCall, serverWith, SheetHarness } from './phone-inbox-sheet.test-support'

vi.mock('../PhoneInboxChatAction', async () => {
  const { createElement } = await import('react')
  return {
    PhoneInboxChatAction: ({ label }: { label: string }) =>
      createElement('button', { type: 'button' }, label)
  }
})

const WORKTREE = 'id:repo-1::/work/lora'

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

const phase = (): string | null =>
  document.querySelector('output')?.getAttribute('data-phase') ?? null

function memoryRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 'mem-7',
    revision: 1,
    type: 'lesson',
    summary: 'Seed 3 diverges above lr 3e-4',
    tags: [],
    scope: { kind: 'project', ref: null },
    source: { kind: 'run', ref: 'lora-rank/run-1' },
    retention: 'durable',
    state: 'pending',
    pinned: false,
    replaces: null,
    supersededBy: null,
    flags: [],
    createdAt: '2026-12-15T09:00:00.000Z',
    updatedAt: '2026-12-15T09:00:00.000Z',
    refreshedAt: null,
    decision: null,
    retired: null,
    lifecycle: 'fresh',
    ...overrides
  }
}

const memoryList = (records: unknown[]) => ({
  view: 'current',
  records,
  counts: { pending: 1, deferred: 0, approved: 0, history: 0 }
})

describe('the memory sheet', () => {
  const item = fixtureItem('memory')

  it('shows the candidate with where it came from and what it would replace', async () => {
    const api = serverWith({
      'researchMemory.list': () =>
        memoryList([
          memoryRecord({ replaces: 'mem-2' }),
          memoryRecord({ id: 'mem-2', state: 'approved', summary: 'Seed 3 is fine' })
        ])
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(await screen.findByText('Seed 3 diverges above lr 3e-4')).toBeInTheDocument()
    expect(
      screen.getByText('Lesson · Whole project · From Run lora-rank/run-1')
    ).toBeInTheDocument()
    expect(screen.getByText('Replaces: Seed 3 is fine')).toBeInTheDocument()
    expect(lastCall(api)).toMatchObject({
      method: 'researchMemory.list',
      params: { worktree: WORKTREE, view: 'current' }
    })
  })

  it('approves with no reason, bound to the hash', async () => {
    const api = serverWith({
      'researchMemory.list': () => memoryList([memoryRecord()]),
      'researchMemory.decide': () => ({ record: memoryRecord({ state: 'approved' }) })
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(phase()).toBe('done'))
    expect(lastCall(api)).toEqual({
      hostId: 'vega',
      method: 'researchMemory.decide',
      params: {
        worktree: WORKTREE,
        id: 'mem-7',
        decision: 'approved',
        reason: null,
        note: null,
        expectedHash: item.contentHash
      }
    })
    expect(document.querySelector('output')).toHaveTextContent(
      'Remembered “Seed 3 diverges above lr 3e-4”'
    )
  })

  it('asks for a reason from the closed set before it defers', async () => {
    const api = serverWith({
      'researchMemory.list': () => memoryList([memoryRecord()]),
      'researchMemory.decide': () => ({ record: memoryRecord({ state: 'deferred' }) })
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Defer' }))
    expect(screen.getByText('Why defer?')).toBeInTheDocument()
    expect(
      screen
        .getAllByRole('button')
        .filter((button) => button.textContent)
        .map((b) => b.textContent)
    ).toEqual(
      expect.arrayContaining([
        'Already remembered',
        'Wrong scope',
        'Not enough evidence',
        'I would rather not keep it',
        'Replaced by something newer',
        'The Run is not verified'
      ])
    )
    expect(api.calls.some((call) => call.method === 'researchMemory.decide')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Not enough evidence' }))
    await waitFor(() => expect(phase()).toBe('done'))
    expect(lastCall(api)?.params).toMatchObject({
      decision: 'deferred',
      reason: 'insufficient_evidence'
    })
  })

  it('rejects with the reason the person picked', async () => {
    const api = serverWith({
      'researchMemory.list': () => memoryList([memoryRecord()]),
      'researchMemory.decide': () => ({ record: memoryRecord({ state: 'rejected' }) })
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }))
    fireEvent.click(screen.getByRole('button', { name: 'Already remembered' }))
    await waitFor(() => expect(phase()).toBe('done'))
    expect(lastCall(api)?.params).toMatchObject({ decision: 'rejected', reason: 'duplicate' })
  })

  it('says it is gone when the candidate is no longer pending', async () => {
    const api = serverWith({
      'researchMemory.list': () => memoryList([memoryRecord({ state: 'approved' })])
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(await screen.findByText(/no longer waiting on the server/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })
})

function graphAnswer(state = 'waiting_person') {
  return {
    graphs: [
      {
        id: 'sweep-a',
        name: 'LoRA sweep',
        nodes: [
          {
            id: 'review-gate',
            state,
            prompt: 'Check the ablation table before the sweep starts.',
            dependsOn: []
          },
          { id: 'train-b', state: 'pending', prompt: '', dependsOn: ['review-gate'] },
          { id: 'train-c', state: 'pending', prompt: '', dependsOn: ['review-gate'] }
        ]
      }
    ],
    problems: [],
    scheduler: true
  }
}

describe('the graph step sheet', () => {
  const item = fixtureItem('graph-node')

  it('shows what the step asks and what waits on it, and approves with a note', async () => {
    const api = serverWith({
      'researchGraph.list': () => graphAnswer(),
      'researchGraph.decide': () => ({ graph: {} })
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(
      await screen.findByText('Check the ablation table before the sweep starts.')
    ).toBeInTheDocument()
    expect(
      screen.getByText('review-gate in “LoRA sweep” · then train-b, train-c')
    ).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Note for the graph'), { target: { value: 'ok' } })
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(phase()).toBe('done'))
    expect(lastCall(api)).toEqual({
      hostId: 'vega',
      method: 'researchGraph.decide',
      params: {
        worktree: WORKTREE,
        id: 'sweep-a',
        node: 'review-gate',
        decision: 'approved',
        note: 'ok',
        expectedHash: item.contentHash
      }
    })
    expect(document.querySelector('output')).toHaveTextContent(
      'Approved review-gate in “LoRA sweep”'
    )
  })

  it('declines', async () => {
    const api = serverWith({
      'researchGraph.list': () => graphAnswer(),
      'researchGraph.decide': () => ({ graph: {} })
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }))
    await waitFor(() => expect(phase()).toBe('done'))
    expect(lastCall(api)?.params).toMatchObject({ decision: 'rejected', note: null })
  })

  it('offers no answer once the step is no longer waiting on the person', async () => {
    const api = serverWith({ 'researchGraph.list': () => graphAnswer('accepted') })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(await screen.findByText('This step is done now.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })
})

describe('the stuck graph step sheet', () => {
  const item = fixtureItem('graph-stuck')

  it('is informational: how long it has not moved, ask the agent, dismiss, and no retry', async () => {
    const api = serverWith({
      'researchGraph.list': () => graphAnswer(),
      'researchInbox.dismiss': () => ({ dismissed: true })
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(await screen.findByText('90m')).toHaveClass('tabular-nums')
    expect(screen.getByRole('button', { name: 'Ask the agent to look' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /try again|retry/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(phase()).toBe('done'))
    expect(lastCall(api)).toEqual({
      hostId: 'vega',
      method: 'researchInbox.dismiss',
      params: { worktree: WORKTREE, id: item.id, expectedHash: item.contentHash }
    })
  })
})
