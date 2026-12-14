// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyResearchDocument } from '../../../../../shared/research/research-records'
import type { ResearchMemoryRecord } from '../../../../../shared/research/research-memory'
import { useFigureTurn } from '../research-figure-turn'
import { useResearchRecords } from '../research-records-store'
import { ResearchChatMemoryCard } from './research-chat-card-memory'
import { testMirrorRequest } from './research-chat-card-mirror.test-support'
import { ResearchChatProposalCard } from './research-chat-card-proposal'
import { ResearchChatSkeletonCard } from './research-chat-card-skeleton'
import { researchChatCardScopeForHome } from './research-chat-card-sources'
import { useResearchChatCardStore } from './research-chat-card-store'
import type { ResearchChatCardChat } from './research-chat-card-types'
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
import { useResearchChatCardSources } from './use-chat-card-sources'

// A chat in a project that lives on a server (runtime:env-1). Every record a card shows is read
// from that server's runtime, and every decision goes back to it; the desktop's IPC is never used.

type FakeServer = {
  calls: { target: unknown; method: string; params: Record<string, unknown> }[]
  intervals: number[]
  rebuttal: { snapshot: unknown; ownerKey: string | null }
}
const fake = vi.hoisted((): FakeServer => ({
  calls: [],
  intervals: [],
  rebuttal: { snapshot: null, ownerKey: null }
}))
vi.mock('@/runtime/runtime-rpc-client', () => ({
  callRuntimeRpc: vi.fn(
    async (target: unknown, method: string, params: Record<string, unknown>) => {
      fake.calls.push({ target, method, params })
      return serverAnswer(method, params)
    }
  )
}))
vi.mock('@/lib/window-visibility-interval', () => ({
  installWindowVisibilityInterval: ({
    run,
    intervalMs
  }: {
    run: () => void
    intervalMs: number
  }) => {
    fake.intervals.push(intervalMs)
    run()
    return () => undefined
  }
}))
vi.mock('@/store', () => ({
  useAppStore: (selector: (state: { unifiedTabsByWorktree: Record<string, unknown> }) => unknown) =>
    selector({ unifiedTabsByWorktree: { 'wt-1': [{ entityId: 'chat-1' }] } })
}))
vi.mock('../research-rebuttal-store', () => ({
  useResearchRebuttal: (selector: (state: typeof fake.rebuttal) => unknown) =>
    selector(fake.rebuttal),
  openRebuttalProject: vi.fn(),
  useRebuttalAutoRefresh: vi.fn()
}))
vi.mock('../research-proposal-delivery', () => ({
  deliverProposalDecision: vi.fn(async () => ({ state: 'sent', to: 'Claude Code' })),
  sendApprovedProposalToExperimentChat: vi.fn()
}))
vi.mock('./research-chat-card-send', () => ({ sendToThisChat: vi.fn(async () => null) }))

const SERVER = { kind: 'environment', environmentId: 'env-1' }
const CHAT: ResearchChatCardChat = {
  sessionId: 'chat-1',
  hostId: 'runtime:env-1',
  workspaceId: 'wt-1',
  workspacePath: '/home/me/lora'
}
const experiment = testExperiment({ hostId: CHAT.hostId, workspacePath: CHAT.workspacePath })
const pendingMemory: ResearchMemoryRecord = {
  id: 'mem-1',
  revision: 1,
  type: 'decision',
  summary: 'Use seeds 0-2 for every LoRA comparison',
  tags: [],
  scope: { kind: 'project', ref: null },
  source: { kind: 'chat', ref: 'chat-1' },
  retention: 'durable',
  state: 'pending',
  pinned: false,
  replaces: null,
  supersededBy: null,
  flags: [],
  createdAt: '2026-12-14T09:00:00.000Z',
  updatedAt: '2026-12-14T09:00:00.000Z',
  refreshedAt: null,
  decision: null,
  retired: null
}

/** What the server's runtime answers; each method is the allowlisted one the IPC maps to. */
function serverAnswer(method: string, params: Record<string, unknown>): unknown {
  switch (method) {
    case 'researchProposals.list':
      return {
        proposals: [
          testProposal({ id: 'proposal-1' }),
          testProposal({ id: 'proposal-2', placement: testPlacement() }),
          testProposal({ id: 'proposal-3', mirror: testMirrorRequest() })
        ],
        unreadable: []
      }
    case 'researchProposals.decide':
      return { proposal: testProposal({ id: String(params.id), state: 'approved' }) }
    case 'researchClaims.audit':
      return {
        exists: true,
        summary: { total: 1, verified: 0, mismatch: 1, missingEvidence: 0, stale: 0 },
        claims: [testClaim()]
      }
    case 'researchClaims.scan':
      return {
        files: [],
        numbers: 2,
        backed: 1,
        unbacked: [{ file: 'paper/main.tex', line: 40, text: '91.2', context: 'reaches 91.2' }]
      }
    case 'researchMemory.list':
      return {
        view: 'current',
        records: [pendingMemory],
        counts: { pending: 1, deferred: 0, approved: 0, history: 0 }
      }
    case 'researchMemory.decide':
      return { record: { ...pendingMemory, state: 'approved' } }
    case 'researchWriting.skeletons':
      return [testSkeleton()]
    case 'researchWriting.skeletonSet':
    case 'researchWriting.skeletonConfirm':
      return testSkeleton({ status: 'confirmed' })
    case 'researchRun.watchList':
      return {
        watches: [
          testWatch('failed', { projectPath: '/home/me/lora' }),
          testWatch('failed', { id: 'w-elsewhere', projectPath: '/home/me/other' })
        ]
      }
    case 'researchGraph.list':
      return { graphs: [] }
    default:
      throw new Error(`The fake server has no ${method}.`)
  }
}

// The desktop's own bridges: a server project must never reach them.
const ipc = {
  researchProposals: { list: vi.fn(), decide: vi.fn() },
  researchMemory: { list: vi.fn(), decide: vi.fn() },
  researchWatches: { list: vi.fn() },
  researchHarness: {
    claimsAudit: vi.fn(),
    claimsScan: vi.fn(),
    writingSkeletons: vi.fn(),
    writingSkeletonSet: vi.fn(),
    writingSkeletonConfirm: vi.fn()
  }
}

function methodsCalled(): string[] {
  return [...new Set(fake.calls.map((call) => call.method))].sort()
}

function expectNoIpc(): void {
  for (const bridge of Object.values(ipc)) {
    for (const call of Object.values(bridge)) {
      expect(call).not.toHaveBeenCalled()
    }
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  fake.calls.length = 0
  fake.intervals.length = 0
  fake.rebuttal.ownerKey = JSON.stringify([CHAT.hostId, CHAT.workspaceId])
  fake.rebuttal.snapshot = testRebuttal({
    proposals: [testReplyProposal()],
    paperChanges: [testPaperChange()]
  })
  Reflect.set(window, 'api', ipc)
  localStorage.clear()
  useResearchChatCardStore.setState({ chats: {}, refreshTick: 0 })
  useFigureTurn.setState({ figures: { fig: testFigureEntry() }, workingSessions: {} })
  useResearchRecords.setState({
    document: { ...emptyResearchDocument(), experiments: [experiment] }
  })
})
afterEach(cleanup)

describe('cards in a chat whose project lives on a server', () => {
  it('shows every kind of card, read from that server and never from this computer', async () => {
    const { result } = renderHook(() =>
      useResearchChatCardSources({
        chat: CHAT,
        scope: researchChatCardScopeForHome({ kind: 'workbench' }),
        enabled: true,
        refreshKey: 0
      })
    )
    const kinds = [
      'proposal',
      'placement',
      'mirror',
      'claim',
      'unbacked',
      'figure',
      'rebuttal-reply',
      'rebuttal-change',
      'skeleton',
      'memory',
      'watch'
    ]
    await waitFor(() =>
      expect(new Set(result.current.map((card) => card.kind))).toEqual(new Set(kinds))
    )
    // The watch on another workspace of the same server stays out.
    expect(result.current.filter((card) => card.kind === 'watch')).toHaveLength(1)
    expect(methodsCalled()).toEqual([
      'researchClaims.audit',
      'researchClaims.scan',
      'researchGraph.list',
      'researchMemory.list',
      'researchProposals.list',
      'researchRun.watchList',
      'researchWriting.skeletons'
    ])
    for (const call of fake.calls.filter((entry) => entry.method !== 'researchGraph.list')) {
      expect(call.target).toEqual(SERVER)
      expect(call.params.worktree).toBe('id:wt-1')
      // Why: the server finds the workspace by its own id; a desktop path means nothing there.
      expect(call.params).not.toHaveProperty('workspacePath')
    }
    expect(fake.calls.find((call) => call.method === 'researchProposals.list')?.params).toEqual({
      worktree: 'id:wt-1',
      experiment: 'lora-r16',
      state: 'pending'
    })
    expectNoIpc()
  })

  it('polls the server for records no faster than every 30 s', async () => {
    const everything = researchChatCardScopeForHome({ kind: 'workbench' })
    // Why without graphs: research graphs read their own host on their own cadence.
    const kinds = new Set([...everything.kinds].filter((kind) => !kind.startsWith('graph')))
    renderHook(() =>
      useResearchChatCardSources({
        chat: CHAT,
        scope: { ...everything, kinds },
        enabled: true,
        refreshKey: 0
      })
    )
    await waitFor(() => expect(fake.intervals.length).toBeGreaterThanOrEqual(5))
    expect(Math.min(...fake.intervals)).toBeGreaterThanOrEqual(30_000)
  })

  it('reads nothing for a project on a host with no Aster runtime to ask', async () => {
    const sshOnly = { ...CHAT, hostId: 'ssh:box' }
    useResearchRecords.setState({
      document: {
        ...emptyResearchDocument(),
        experiments: [testExperiment({ hostId: 'ssh:box', workspacePath: CHAT.workspacePath })]
      }
    })
    renderHook(() =>
      useResearchChatCardSources({
        chat: sshOnly,
        scope: researchChatCardScopeForHome({ kind: 'workbench' }),
        enabled: true,
        refreshKey: 0
      })
    )
    await Promise.resolve()
    expect(fake.calls.filter((call) => call.method !== 'researchGraph.list')).toEqual([])
    expectNoIpc()
  })

  it('approves a proposal on the server', async () => {
    const decided = vi.fn()
    render(
      <ResearchChatProposalCard
        card={{
          id: 'proposal:e:proposal-1',
          kind: 'proposal',
          at: AT,
          data: { proposal: testProposal({ id: 'proposal-1' }), experiment }
        }}
        chat={CHAT}
        decided={decided}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(decided).toHaveBeenCalled())
    expect(fake.calls).toEqual([
      {
        target: SERVER,
        method: 'researchProposals.decide',
        params: {
          worktree: 'id:wt-1',
          experiment: 'lora-r16',
          id: 'proposal-1',
          decision: 'approved',
          note: null
        }
      }
    ])
    expectNoIpc()
  })

  it('remembers a memory candidate on the server', async () => {
    const decided = vi.fn()
    render(
      <ResearchChatMemoryCard
        card={{
          id: 'memory:mem-1:1',
          kind: 'memory',
          at: AT,
          data: { record: pendingMemory, replaced: null }
        }}
        chat={CHAT}
        decided={decided}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(decided).toHaveBeenCalled())
    expect(fake.calls).toEqual([
      {
        target: SERVER,
        method: 'researchMemory.decide',
        params: {
          worktree: 'id:wt-1',
          id: 'mem-1',
          decision: 'approved',
          reason: null,
          note: null
        }
      }
    ])
    expectNoIpc()
  })

  it('confirms a skeleton on the server', async () => {
    const decided = vi.fn()
    render(
      <ResearchChatSkeletonCard
        card={{
          id: 'skeleton:intro',
          kind: 'skeleton',
          at: AT,
          data: { skeleton: testSkeleton() }
        }}
        chat={CHAT}
        decided={decided}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Confirm/ }))
    await waitFor(() => expect(decided).toHaveBeenCalled())
    expect(fake.calls).toEqual([
      {
        target: SERVER,
        method: 'researchWriting.skeletonConfirm',
        params: { worktree: 'id:wt-1', section: 'intro' }
      }
    ])
    expectNoIpc()
  })
})
