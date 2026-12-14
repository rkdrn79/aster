// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { emptyResearchDocument } from '../../../../../shared/research/research-records'
import { useFigureTurn } from '../research-figure-turn'
import { useResearchRecords } from '../research-records-store'
import { researchChatCardScopeForHome } from './research-chat-card-sources'
import { useResearchChatCardStore } from './research-chat-card-store'
import type { ResearchChatCardKind } from './research-chat-card-types'
import {
  TEST_CHAT,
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

type RebuttalFake = { snapshot: ReturnType<typeof testRebuttal> | null; ownerKey: string | null }
const fake = vi.hoisted(
  (): {
    rebuttal: RebuttalFake
    openRebuttalProject: Mock
    autoRefresh: Mock
    tabs: { entityId: string }[]
  } => ({
    rebuttal: { snapshot: null, ownerKey: null },
    openRebuttalProject: vi.fn(),
    autoRefresh: vi.fn(),
    tabs: [{ entityId: 'chat-1' }, { entityId: 'chat-2' }]
  })
)
vi.mock('@/store', () => ({
  useAppStore: (selector: (state: { unifiedTabsByWorktree: Record<string, unknown> }) => unknown) =>
    selector({ unifiedTabsByWorktree: { 'wt-1': fake.tabs } })
}))
vi.mock('../research-rebuttal-store', () => ({
  useResearchRebuttal: (selector: (state: typeof fake.rebuttal) => unknown) =>
    selector(fake.rebuttal),
  openRebuttalProject: fake.openRebuttalProject,
  useRebuttalAutoRefresh: fake.autoRefresh
}))

const api = {
  researchProposals: { list: vi.fn() },
  researchWatches: { list: vi.fn() },
  researchHarness: {
    claimsAudit: vi.fn(),
    claimsScan: vi.fn(),
    writingSkeletons: vi.fn()
  }
}

const everything = researchChatCardScopeForHome({ kind: 'workbench' })
const experiment = testExperiment()

function sources(
  input: {
    enabled?: boolean
    kinds?: readonly ResearchChatCardKind[]
    experimentId?: string | null
    refreshKey?: number
  } = {}
) {
  const scope = input.kinds
    ? { ...everything, kinds: new Set(input.kinds), experimentId: input.experimentId ?? null }
    : everything
  return renderHook(
    (props: { refreshKey: number }) =>
      useResearchChatCardSources({
        chat: TEST_CHAT,
        scope,
        enabled: input.enabled ?? true,
        refreshKey: props.refreshKey
      }),
    { initialProps: { refreshKey: input.refreshKey ?? 0 } }
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  Reflect.set(window, 'api', api)
  localStorage.clear()
  useResearchChatCardStore.setState({ chats: {}, refreshTick: 0 })
  useFigureTurn.setState({ figures: {}, workingSessions: {} })
  useResearchRecords.setState({
    document: { ...emptyResearchDocument(), experiments: [experiment] }
  })
  fake.rebuttal.snapshot = null
  fake.rebuttal.ownerKey = null
  api.researchProposals.list.mockResolvedValue({ proposals: [testProposal()] })
  api.researchWatches.list.mockResolvedValue([testWatch('failed')])
  api.researchHarness.claimsAudit.mockResolvedValue({
    exists: true,
    summary: { total: 2, verified: 1, mismatch: 1, missingEvidence: 0, stale: 0 },
    claims: [testClaim(), testClaim({ id: 'c4', status: 'verified' })]
  })
  api.researchHarness.claimsScan.mockResolvedValue({
    files: [],
    numbers: 4,
    backed: 3,
    unbacked: [{ file: 'paper/main.tex', line: 40, text: '91.2', context: 'reaches 91.2' }]
  })
  api.researchHarness.writingSkeletons.mockResolvedValue([testSkeleton()])
})
afterEach(cleanup)

describe('useResearchChatCardSources', () => {
  it('reads each record the project waits on the person for, and gives each its card', async () => {
    fake.rebuttal.ownerKey = JSON.stringify(['local', 'wt-1'])
    fake.rebuttal.snapshot = testRebuttal({
      proposals: [testReplyProposal()],
      paperChanges: [testPaperChange()]
    })
    const { result } = sources()
    await waitFor(() => expect(new Set(result.current.map((card) => card.kind)).size).toBe(7))
    expect(new Set(result.current.map((card) => card.kind))).toEqual(
      new Set([
        'proposal',
        'claim',
        'unbacked',
        'rebuttal-reply',
        'rebuttal-change',
        'skeleton',
        'watch'
      ])
    )
    expect(api.researchProposals.list).toHaveBeenCalledWith({
      workspacePath: '/proj',
      experiment: 'lora-r16',
      state: 'pending'
    })
    expect(api.researchHarness.claimsAudit).toHaveBeenCalledWith({ workspacePath: '/proj' })
    expect(api.researchWatches.list).toHaveBeenCalledWith({ workspacePath: '/proj', all: true })
  })

  it('anchors a claim at the moment it was first seen, and remembers that', async () => {
    const { result } = sources({ kinds: ['claim'] })
    await waitFor(() => expect(result.current).toHaveLength(1))
    await waitFor(() => {
      const seen = useResearchChatCardStore.getState().chats['chat-1']?.firstSeen ?? {}
      expect(Object.keys(seen)).toHaveLength(1)
    })
    const [card] = result.current
    const seenAt = useResearchChatCardStore.getState().chats['chat-1']?.firstSeen[card?.id ?? '']
    await waitFor(() => expect(result.current[0]?.at).toBe(seenAt))
  })

  it('reads nothing for a chat that is not on screen', async () => {
    sources({ enabled: false })
    await Promise.resolve()
    expect(api.researchProposals.list).not.toHaveBeenCalled()
    expect(api.researchHarness.claimsAudit).not.toHaveBeenCalled()
    expect(api.researchWatches.list).not.toHaveBeenCalled()
    expect(api.researchHarness.writingSkeletons).not.toHaveBeenCalled()
    expect(fake.openRebuttalProject).not.toHaveBeenCalled()
  })

  it('reads only the records of the kinds a chat shows', async () => {
    const { result } = sources({ kinds: ['skeleton'] })
    await waitFor(() => expect(result.current.map((card) => card.kind)).toEqual(['skeleton']))
    expect(api.researchProposals.list).not.toHaveBeenCalled()
    expect(api.researchHarness.claimsAudit).not.toHaveBeenCalled()
    expect(api.researchWatches.list).not.toHaveBeenCalled()
  })

  it('counts a placement proposal like a proposal: one card of its own kind, in the same read', async () => {
    api.researchProposals.list.mockResolvedValue({
      proposals: [
        testProposal({ id: 'p-1' }),
        testProposal({ id: 'p-2', placement: testPlacement() })
      ]
    })
    const { result } = sources({ kinds: ['proposal', 'placement'] })
    await waitFor(() => expect(result.current).toHaveLength(2))
    expect(result.current.map((card) => card.kind)).toEqual(['proposal', 'placement'])
    expect(api.researchProposals.list).toHaveBeenCalledTimes(1)
  })

  it('shows a chat only the kind of proposal it asks about', async () => {
    api.researchProposals.list.mockResolvedValue({
      proposals: [
        testProposal({ id: 'p-1' }),
        testProposal({ id: 'p-2', placement: testPlacement() })
      ]
    })
    const { result } = sources({ kinds: ['placement'] })
    await waitFor(() => expect(result.current.map((card) => card.kind)).toEqual(['placement']))
  })

  it('reads only the Experiment an Experiment chat belongs to', async () => {
    const other = testExperiment({
      id: '22222222-2222-4222-8222-222222222222',
      catalogSlug: 'other'
    })
    useResearchRecords.setState({
      document: { ...emptyResearchDocument(), experiments: [experiment, other] }
    })
    const { result } = sources({ kinds: ['proposal'], experimentId: other.id })
    await waitFor(() => expect(result.current).toHaveLength(1))
    expect(api.researchProposals.list).toHaveBeenCalledTimes(1)
    expect(api.researchProposals.list.mock.calls[0]?.[0]).toMatchObject({ experiment: 'other' })
  })

  it('leaves out an archived Experiment and one the harness cannot read', async () => {
    useResearchRecords.setState({
      document: {
        ...emptyResearchDocument(),
        experiments: [
          testExperiment({ archived: true }),
          testExperiment({ id: '33333333-3333-4333-8333-333333333333', hostId: 'ssh:box' }),
          testExperiment({ id: '44444444-4444-4444-8444-444444444444', catalogSlug: '$(id)' })
        ]
      }
    })
    sources({ kinds: ['proposal'] })
    await Promise.resolve()
    expect(api.researchProposals.list).not.toHaveBeenCalled()
  })

  it('shows a figure turn of this chat as it finishes, without reading anything', () => {
    const { result } = sources({ kinds: ['figure'] })
    expect(result.current).toEqual([])
    act(() => {
      useFigureTurn.setState({ figures: { fig: testFigureEntry() } })
    })
    expect(result.current.map((card) => card.id)).toEqual(['figure:7'])
    act(() => {
      useFigureTurn.setState({ figures: { fig: testFigureEntry({}, true) } })
    })
    expect(result.current).toEqual([])
  })

  it('reads again when the chat finishes a turn', async () => {
    const { result, rerender } = sources({ kinds: ['proposal'] })
    await waitFor(() => expect(result.current).toHaveLength(1))
    const reads = api.researchProposals.list.mock.calls.length
    rerender({ refreshKey: 1 })
    await waitFor(() => expect(api.researchProposals.list.mock.calls.length).toBeGreaterThan(reads))
  })

  it('opens a project’s rebuttal once when nothing has, and not when it is open', () => {
    sources({ kinds: ['rebuttal-reply'] })
    expect(fake.openRebuttalProject).toHaveBeenCalledWith({
      hostId: 'local',
      workspaceId: 'wt-1',
      workspacePath: '/proj'
    })
    cleanup()
    vi.clearAllMocks()
    fake.rebuttal.ownerKey = JSON.stringify(['local', 'wt-1'])
    sources({ kinds: ['rebuttal-reply'] })
    expect(fake.openRebuttalProject).not.toHaveBeenCalled()
  })

  it('keeps the last records when a read fails, so a card does not vanish on a blip', async () => {
    const { result, rerender } = sources({ kinds: ['proposal'] })
    await waitFor(() => expect(result.current).toHaveLength(1))
    api.researchProposals.list.mockRejectedValue(new Error('EIO'))
    rerender({ refreshKey: 1 })
    await waitFor(() => expect(api.researchProposals.list).toHaveBeenCalledTimes(2))
    expect(result.current).toHaveLength(1)
  })
})
