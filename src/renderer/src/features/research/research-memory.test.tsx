// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import ko from '@/i18n/locales/ko.json'
import type {
  ResearchMemoryList,
  ResearchMemoryRecord
} from '../../../../shared/research/research-memory'
import { ResearchChatMemoryCard } from './chat-cards/research-chat-card-memory'
import { memoryCards } from './chat-cards/research-chat-card-sources'
import { TEST_CHAT } from './chat-cards/research-chat-card.test-support'
import { ResearchMemoryPanel } from './ResearchMemoryPanel'
import { RuntimeRpcCallError } from '@/runtime/runtime-rpc-result'

const workspace = vi.hoisted(() => ({ hostId: 'local' }))
vi.mock('./research-workspace-context', () => ({
  selectResearchWorkspaceContext: () => ({
    hostId: workspace.hostId,
    workspaceId: 'wt-1',
    workspacePath: '/proj'
  })
}))
const runtime = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/runtime/runtime-rpc-client', () => ({ callRuntimeRpc: runtime.call }))

const toasts = vi.hoisted(() => ({
  plain: vi.fn<(message: string, options?: { action?: { onClick: () => void } }) => void>(),
  success: vi.fn(),
  error: vi.fn()
}))
vi.mock('sonner', () => ({
  toast: Object.assign(toasts.plain, {
    success: toasts.success,
    error: toasts.error,
    dismiss: vi.fn()
  })
}))
const clipboard = vi.hoisted(() => ({ write: vi.fn(async () => undefined) }))

const api = {
  list: vi.fn<(params: unknown) => Promise<ResearchMemoryList>>(),
  decide: vi.fn(),
  edit: vi.fn(),
  retire: vi.fn(),
  restore: vi.fn()
}

function record(overrides: Partial<ResearchMemoryRecord> = {}): ResearchMemoryRecord {
  return {
    id: 'mem-1',
    revision: 1,
    type: 'decision',
    summary: 'Use seeds 0-2 for every LoRA comparison',
    tags: [],
    scope: { kind: 'experiment', ref: 'lora-rank' },
    source: { kind: 'run', ref: 'lora-rank/seed-1' },
    retention: 'durable',
    state: 'pending',
    pinned: false,
    replaces: null,
    supersededBy: null,
    flags: ['run_not_verified'],
    createdAt: '2026-12-14T09:00:00.000Z',
    updatedAt: '2026-12-14T09:00:00.000Z',
    refreshedAt: null,
    decision: null,
    retired: null,
    ...overrides
  }
}

function listOf(records: ResearchMemoryRecord[]): ResearchMemoryList {
  return {
    view: 'all',
    records,
    counts: {
      pending: records.filter((item) => item.state === 'pending').length,
      deferred: records.filter((item) => item.state === 'deferred').length,
      approved: records.filter((item) => item.state === 'approved' && !item.retired).length,
      history: records.filter((item) => item.retired).length
    }
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  workspace.hostId = 'local'
  Reflect.set(window, 'api', {
    researchMemory: api,
    ui: { writeClipboardText: clipboard.write }
  })
  api.decide.mockResolvedValue({ record: record() })
  api.edit.mockResolvedValue({ record: record() })
  api.retire.mockResolvedValue({ record: record() })
})
afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
})

function cardOf(item: ResearchMemoryRecord, replaced: ResearchMemoryRecord | null = null) {
  return {
    id: `memory:${item.id}:1`,
    kind: 'memory' as const,
    at: 0,
    data: { record: item, replaced }
  }
}

async function pick(trigger: string, item: string): Promise<void> {
  fireEvent.keyDown(screen.getByRole('button', { name: new RegExp(trigger) }), { key: 'Enter' })
  fireEvent.click(await screen.findByRole('menuitem', { name: item }))
}

describe('memory card', () => {
  it('asks "Remember this?" with where the fact came from and a warning for an unverified Run', () => {
    render(<ResearchChatMemoryCard card={cardOf(record())} chat={TEST_CHAT} decided={vi.fn()} />)
    expect(screen.getByText('Remember this?')).toBeInTheDocument()
    expect(screen.getByText('Use seeds 0-2 for every LoRA comparison')).toBeInTheDocument()
    expect(
      screen.getByText('Decision · Experiment lora-rank · From Run lora-rank/seed-1')
    ).toBeInTheDocument()
    expect(screen.getByText('The Run behind this is not verified yet')).toBeInTheDocument()
  })

  it('approves as the person and collapses to a receipt', async () => {
    const decided = vi.fn()
    render(<ResearchChatMemoryCard card={cardOf(record())} chat={TEST_CHAT} decided={decided} />)
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() =>
      expect(decided).toHaveBeenCalledWith('Remembered “Use seeds 0-2 for every LoRA comparison”')
    )
    expect(api.decide).toHaveBeenCalledWith({
      workspacePath: '/proj',
      id: 'mem-1',
      decision: 'approved',
      reason: null,
      note: null
    })
  })

  it('rejects and defers with a reason picked from the closed set', async () => {
    const decided = vi.fn()
    render(<ResearchChatMemoryCard card={cardOf(record())} chat={TEST_CHAT} decided={decided} />)
    await pick('Reject', 'Not enough evidence')
    await waitFor(() => expect(decided).toHaveBeenCalledTimes(1))
    expect(api.decide).toHaveBeenLastCalledWith(
      expect.objectContaining({ decision: 'rejected', reason: 'insufficient_evidence' })
    )
    await pick('Defer', 'The Run is not verified')
    await waitFor(() => expect(decided).toHaveBeenCalledTimes(2))
    expect(api.decide).toHaveBeenLastCalledWith(
      expect.objectContaining({ decision: 'deferred', reason: 'run_not_verified' })
    )
  })

  it('stays open and says why when the harness refuses', async () => {
    api.decide.mockRejectedValue(new Error('Error: not found'))
    const decided = vi.fn()
    render(<ResearchChatMemoryCard card={cardOf(record())} chat={TEST_CHAT} decided={decided} />)
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('not found')
    expect(decided).not.toHaveBeenCalled()
  })

  it('shows the record it replaces', () => {
    render(
      <ResearchChatMemoryCard
        card={cardOf(
          record({ replaces: 'mem-0' }),
          record({ id: 'mem-0', summary: 'Use seeds 0-1', state: 'approved' })
        )}
        chat={TEST_CHAT}
        decided={vi.fn()}
      />
    )
    expect(screen.getByText('Replaces: Use seeds 0-1')).toBeInTheDocument()
  })

  it('draws in Korean with no English left over', async () => {
    i18n.addResourceBundle('ko', 'translation', ko, true, true)
    await i18n.changeLanguage('ko')
    render(<ResearchChatMemoryCard card={cardOf(record())} chat={TEST_CHAT} decided={vi.fn()} />)
    expect(screen.getByText('기억할까요?')).toBeInTheDocument()
    expect(screen.getByText('결정 · 실험 lora-rank · Run lora-rank/seed-1에서')).toBeInTheDocument()
    expect(screen.getByText('이 내용의 근거 Run이 아직 검증되지 않았습니다')).toBeInTheDocument()
    for (const name of ['승인', '거절', '보류']) {
      expect(screen.getByRole('button', { name: new RegExp(name) })).toBeInTheDocument()
    }
    expect(screen.queryByText(/Remember this|Approve|Reject|Defer|Decision/)).toBeNull()
  })
})

describe('memory cards from a list', () => {
  it('makes one card per pending record, keyed by revision, with the record it replaces', () => {
    const old = record({ id: 'mem-0', state: 'approved', summary: 'Use seeds 0-1', flags: [] })
    const next = record({ id: 'mem-2', replaces: 'mem-0', revision: 2 })
    const done = record({ id: 'mem-3', state: 'approved' })
    const cards = memoryCards(listOf([old, next, done]))
    expect(cards.map((card) => card.id)).toEqual(['memory:mem-2:2'])
    expect(cards[0].data.replaced?.id).toBe('mem-0')
    expect(memoryCards(null)).toEqual([])
  })
})

describe('memory panel', () => {
  const records = [
    record(),
    record({
      id: 'mem-2',
      type: 'dead-end',
      summary: 'Cosine restarts did not help r8',
      state: 'approved',
      retention: 'short',
      flags: [],
      source: { kind: 'chat', ref: 'abc' },
      scope: { kind: 'project', ref: null },
      lifecycle: 'stale'
    }),
    record({
      id: 'mem-3',
      type: 'server-fact',
      summary: 'Node gpu-a has 8 GPUs',
      state: 'approved',
      retention: 'short',
      pinned: true,
      flags: [],
      scope: { kind: 'server', ref: 'gpu-a' },
      source: { kind: 'chat', ref: 'abc' },
      lifecycle: 'fresh'
    }),
    record({
      id: 'mem-0',
      summary: 'Use seeds 0-1',
      state: 'approved',
      flags: [],
      supersededBy: 'mem-1',
      retired: { reason: 'superseded', at: '2026-12-13T00:00:00.000Z', by: 'user' }
    })
  ]

  async function panel(): Promise<void> {
    api.list.mockResolvedValue(listOf(records))
    render(<ResearchMemoryPanel />)
    await screen.findByText('Waiting for you')
  }

  it('lists what waits, what is remembered with pinned first, and what left', async () => {
    await panel()
    expect(api.list).toHaveBeenCalledWith({ workspacePath: '/proj', view: 'all' })
    expect(screen.getByText('2 remembered · 1 waiting')).toBeInTheDocument()
    const remembered = screen.getByText('Remembered').closest('section')!
    const rows = within(remembered).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Node gpu-a has 8 GPUs')
    expect(rows[1]).toHaveTextContent('Cosine restarts did not help r8')
    expect(rows[1]).toHaveTextContent('Not confirmed for 14 days')
    expect(screen.getByText('History').closest('details')).toHaveTextContent('Replaced by mem-1')
  })

  it('pins, keeps, retires and rewords through the person calls', async () => {
    await panel()
    const stale = screen.getByText('Cosine restarts did not help r8').closest('li')!
    fireEvent.click(within(stale).getByRole('button', { name: 'Keep' }))
    await waitFor(() =>
      expect(api.edit).toHaveBeenCalledWith({ workspacePath: '/proj', id: 'mem-2', keep: true })
    )
    fireEvent.click(within(stale).getByRole('button', { name: 'Pin' }))
    await waitFor(() =>
      expect(api.edit).toHaveBeenCalledWith({ workspacePath: '/proj', id: 'mem-2', pinned: true })
    )
    fireEvent.click(within(stale).getByRole('button', { name: 'Edit' }))
    const box = within(stale).getByRole('textbox', { name: 'Summary' })
    fireEvent.change(box, { target: { value: 'Cosine restarts did not help r8 or r16' } })
    fireEvent.click(within(stale).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(api.edit).toHaveBeenCalledWith({
        workspacePath: '/proj',
        id: 'mem-2',
        summary: 'Cosine restarts did not help r8 or r16'
      })
    )
    fireEvent.click(within(stale).getByRole('button', { name: 'Retire' }))
    await waitFor(() =>
      expect(api.retire).toHaveBeenCalledWith({ workspacePath: '/proj', id: 'mem-2' })
    )
  })

  it('approves a waiting record from the panel too', async () => {
    await panel()
    const waiting = screen.getByText('Use seeds 0-2 for every LoRA comparison').closest('li')!
    fireEvent.click(within(waiting).getByRole('button', { name: 'Approve' }))
    await waitFor(() =>
      expect(api.decide).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'mem-1', decision: 'approved' })
      )
    )
  })

  it('draws in Korean', async () => {
    i18n.addResourceBundle('ko', 'translation', ko, true, true)
    await i18n.changeLanguage('ko')
    api.list.mockResolvedValue(listOf(records))
    render(<ResearchMemoryPanel />)
    await screen.findByText('확인 대기')
    expect(screen.getByText('프로젝트 기억')).toBeInTheDocument()
    expect(screen.getByText('기억 2개 · 대기 1개')).toBeInTheDocument()
    expect(screen.getByText('기억 중')).toBeInTheDocument()
    expect(screen.getByText('기록')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '고정' }).length).toBeGreaterThan(0)
    expect(screen.getByText('서버 정보 · 서버 gpu-a · 대화에서 · 고정됨')).toBeInTheDocument()
    expect(screen.queryByText(/Waiting for you|Remembered|Pin\b|Retire/)).toBeNull()
  })

  it('copies a record as text or Markdown from its menu, and right-click lists the same actions', async () => {
    await panel()
    const stale = screen.getByText('Cosine restarts did not help r8').closest('li')!
    fireEvent.keyDown(within(stale).getByRole('button', { name: 'More actions' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy text' }))
    await waitFor(() =>
      expect(clipboard.write).toHaveBeenCalledWith('Cosine restarts did not help r8')
    )
    expect(toasts.success).toHaveBeenCalledWith('Copied')
    fireEvent.contextMenu(stale)
    const names = (await screen.findAllByRole('menuitem')).map((item) => item.textContent)
    expect(names).toEqual(
      expect.arrayContaining(['Copy text', 'Copy as Markdown', 'Keep', 'Pin', 'Edit', 'Retire'])
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy as Markdown' }))
    await waitFor(() =>
      expect(clipboard.write).toHaveBeenLastCalledWith(
        '**Dead end · Whole project**\n\nCosine restarts did not help r8\n\n_From a chat · mem-2_'
      )
    )
  })

  it('edits in place: Esc cancels, and Cmd+Enter saves', async () => {
    await panel()
    const stale = screen.getByText('Cosine restarts did not help r8').closest('li')!
    fireEvent.click(within(stale).getByRole('button', { name: 'Edit' }))
    const box = within(stale).getByRole('textbox', { name: 'Summary' })
    expect(box).toHaveFocus()
    fireEvent.change(box, { target: { value: 'Something else' } })
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(within(stale).queryByRole('textbox', { name: 'Summary' })).toBeNull()
    expect(api.edit).not.toHaveBeenCalled()
    fireEvent.click(within(stale).getByRole('button', { name: 'Edit' }))
    const again = within(stale).getByRole('textbox', { name: 'Summary' })
    fireEvent.change(again, { target: { value: 'Cosine restarts did not help r4' } })
    fireEvent.keyDown(again, { key: 'Enter', metaKey: true })
    await waitFor(() =>
      expect(api.edit).toHaveBeenCalledWith({
        workspacePath: '/proj',
        id: 'mem-2',
        summary: 'Cosine restarts did not help r4'
      })
    )
  })

  it('says a retired record stays in History, and Undo brings it back', async () => {
    await panel()
    const stale = screen.getByText('Cosine restarts did not help r8').closest('li')!
    fireEvent.click(within(stale).getByRole('button', { name: 'Retire' }))
    await waitFor(() =>
      expect(toasts.plain).toHaveBeenCalledWith(
        'Retired “Cosine restarts did not help r8”. It stays in History.',
        { action: { label: 'Undo', onClick: expect.any(Function) } }
      )
    )
    const undo = toasts.plain.mock.lastCall?.[1]?.action?.onClick ?? (() => undefined)
    api.restore.mockResolvedValueOnce({ record: record() })
    undo()
    await waitFor(() =>
      expect(api.restore).toHaveBeenCalledWith({ workspacePath: '/proj', id: 'mem-2' })
    )
    expect(toasts.error).not.toHaveBeenCalled()
    api.restore.mockRejectedValueOnce(
      new Error('mem-2 is already back in memory, so there is nothing to restore')
    )
    undo()
    await waitFor(() =>
      expect(toasts.error).toHaveBeenCalledWith(
        'Couldn’t bring back “Cosine restarts did not help r8”',
        { description: 'mem-2 is already back in memory, so there is nothing to restore' }
      )
    )
  })

  it('offers a filter once the list is long, and keeps the matching records', async () => {
    const many = Array.from({ length: 8 }, (_, index) =>
      record({
        id: `mem-${index + 10}`,
        summary: index === 3 ? 'Warmup of 500 steps is needed' : `Note number ${index}`,
        state: 'approved',
        flags: [],
        scope: { kind: 'project', ref: null }
      })
    )
    api.list.mockResolvedValue(listOf(many))
    render(<ResearchMemoryPanel />)
    const field = await screen.findByRole('searchbox', { name: 'Filter memory' })
    fireEvent.change(field, { target: { value: 'warmup' } })
    expect(screen.getByText('Warmup of 500 steps is needed')).toBeInTheDocument()
    expect(screen.queryByText('Note number 0')).toBeNull()
    fireEvent.change(field, { target: { value: 'zzz' } })
    expect(screen.getByText('No memory matches “zzz”')).toBeInTheDocument()
  })

  it('says so on a project whose host has no Aster runtime to ask', async () => {
    workspace.hostId = 'ssh-1'
    render(<ResearchMemoryPanel />)
    expect(await screen.findByText(/another machine/)).toBeInTheDocument()
    expect(api.list).not.toHaveBeenCalled()
    expect(runtime.call).not.toHaveBeenCalled()
  })

  it('reads a server project through that server and decides there as the person', async () => {
    workspace.hostId = 'runtime:env-1'
    runtime.call.mockResolvedValue(listOf(records))
    render(<ResearchMemoryPanel />)
    await screen.findByText('Waiting for you')
    expect(api.list).not.toHaveBeenCalled()
    expect(runtime.call).toHaveBeenCalledWith(
      { kind: 'environment', environmentId: 'env-1' },
      'researchMemory.list',
      { view: 'all', worktree: 'id:wt-1' }
    )
    runtime.call.mockResolvedValue({ record: record() })
    const waiting = screen.getByText('Use seeds 0-2 for every LoRA comparison').closest('li')!
    fireEvent.click(within(waiting).getByRole('button', { name: 'Approve' }))
    await waitFor(() =>
      expect(runtime.call).toHaveBeenCalledWith(
        { kind: 'environment', environmentId: 'env-1' },
        'researchMemory.decide',
        { id: 'mem-1', decision: 'approved', reason: null, note: null, worktree: 'id:wt-1' }
      )
    )
    expect(api.decide).not.toHaveBeenCalled()
  })

  it('shows a quiet "server not connected" instead of an empty list', async () => {
    workspace.hostId = 'runtime:env-1'
    runtime.call.mockRejectedValue(
      new RuntimeRpcCallError({
        id: 'researchMemory.list',
        ok: false,
        error: { code: 'remote_runtime_unavailable', message: 'down' },
        _meta: { runtimeId: 'r' }
      })
    )
    render(<ResearchMemoryPanel />)
    await screen.findByText('Server not connected')
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Server not connected')
    expect(within(status).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText('Remembered')).toBeNull()
  })
})
