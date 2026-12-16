// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useContext } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { NativeChatHostRowsContext } from '@/components/native-chat/native-chat-host-rows'
import { emptyResearchDocument } from '../../../../../shared/research/research-records'
import { researchConversationHomeKey } from '../research-conversation-home'
import { withResearchChatBranch } from '../research-chat-branches'
import { useResearchRecords } from '../research-records-store'
import { ResearchChatCardsProvider, researchChatHostRows } from './ResearchChatCardsProvider'
import { clearResearchChatCards, registerResearchChatCard } from './research-chat-card-registry'
import { useResearchChatCardStore } from './research-chat-card-store'
import type { ResearchChatCard, ResearchChatCardProps } from './research-chat-card-types'
import { AT, TEST_CHAT, testClaim } from './research-chat-card.test-support'

type FakeState = {
  settings: { researchUiEnabled: boolean }
  scope: { hostId: string; workspacePath: string } | null
}
const fake = vi.hoisted((): { state: FakeState; sources: Mock } => ({
  state: {
    settings: { researchUiEnabled: true },
    scope: { hostId: 'local', workspacePath: '/proj' }
  },
  sources: vi.fn()
}))
vi.mock('@/store', () => ({
  useAppStore: (selector: (state: FakeState) => unknown) => selector(fake.state)
}))
vi.mock('../research-workspace-context', () => ({
  selectLibraryScopeKeyParts: (state: FakeState) => state.scope
}))
vi.mock('./use-chat-card-sources', () => ({ useResearchChatCardSources: fake.sources }))
// The built-in cards are not under test here; a probe stands in for each kind.
vi.mock('./register-research-chat-cards', () => ({ registerResearchChatCards: () => undefined }))

function claimCard(id: string, at: number): ResearchChatCard {
  return { id, kind: 'claim', at, data: { claim: testClaim({ id }) } }
}

function ClaimProbe({ card, decided }: ResearchChatCardProps<'claim'>): React.JSX.Element {
  return (
    <button type="button" onClick={() => decided(`Decided ${card.data.claim.id}`)}>
      Card {card.data.claim.id}
    </button>
  )
}

/** The rows the provider gives the chat, drawn in the order the chat would place them. */
function Rows(): React.JSX.Element {
  const rows = useContext(NativeChatHostRowsContext)
  return (
    <ol>
      {rows.map((row) => (
        <li key={row.id} data-at={row.at} data-skip={String(row.skipBeforeLoaded ?? false)}>
          {row.node}
        </li>
      ))}
    </ol>
  )
}

function renderProvider(props: { isVisible?: boolean; isWorking?: boolean } = {}) {
  const element = (next: { isVisible?: boolean; isWorking?: boolean }) => (
    <ResearchChatCardsProvider
      sessionId="chat-1"
      workspaceId="wt-1"
      isVisible={next.isVisible ?? true}
      isWorking={next.isWorking ?? false}
    >
      <Rows />
    </ResearchChatCardsProvider>
  )
  const view = render(element(props))
  return {
    ...view,
    again: (next: { isVisible?: boolean; isWorking?: boolean }) => view.rerender(element(next))
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  Reflect.set(window, 'api', {})
  localStorage.clear()
  useResearchChatCardStore.setState({ chats: {}, refreshTick: 0 })
  useResearchRecords.setState({ document: emptyResearchDocument() })
  fake.state.settings.researchUiEnabled = true
  fake.state.scope = { hostId: 'local', workspacePath: '/proj' }
  fake.sources.mockReturnValue([])
  clearResearchChatCards()
  registerResearchChatCard('claim', ClaimProbe)
})
afterEach(cleanup)

describe('ResearchChatCardsProvider', () => {
  it('gives the chat one row per card, anchored where the record stands', () => {
    fake.sources.mockReturnValue([claimCard('b', AT + 10), claimCard('a', AT)])
    renderProvider()
    const items = screen.getAllByRole('listitem')
    expect(items.map((item) => item.getAttribute('data-at'))).toEqual([String(AT), String(AT + 10)])
    expect(screen.getByRole('button', { name: 'Card a' })).toBeInTheDocument()
  })

  it('reads nothing and draws nothing outside a research project', () => {
    fake.state.settings.researchUiEnabled = false
    fake.sources.mockReturnValue([claimCard('a', AT)])
    renderProvider()
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(fake.sources).not.toHaveBeenCalled()

    cleanup()
    fake.state.settings.researchUiEnabled = true
    fake.state.scope = null
    renderProvider()
    expect(fake.sources).not.toHaveBeenCalled()
  })

  it('collapses a decided card to a receipt that keeps its place, and remembers it', () => {
    fake.sources.mockReturnValue([claimCard('a', AT), claimCard('b', AT + 10)])
    renderProvider()
    fireEvent.click(screen.getByRole('button', { name: 'Card a' }))
    expect(screen.getByRole('status')).toHaveTextContent('Decided a')
    expect(screen.queryByRole('button', { name: 'Card a' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Card b' })).toBeInTheDocument()
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]).toContainElement(screen.getByRole('status'))
    expect(rows[0]?.getAttribute('data-skip')).toBe('true')
    expect(rows[1]?.getAttribute('data-skip')).toBe('false')
    const saved = JSON.parse(localStorage.getItem('aster.research-chat-cards.v1') ?? '{}')
    expect(saved['chat-1'].receipts.a).toMatchObject({ kind: 'claim', at: AT, text: 'Decided a' })
  })

  it('keeps showing a receipt after its record is gone', () => {
    fake.sources.mockReturnValue([claimCard('a', AT)])
    const view = renderProvider()
    fireEvent.click(screen.getByRole('button', { name: 'Card a' }))
    fake.sources.mockReturnValue([])
    view.again({})
    expect(screen.getByRole('status')).toHaveTextContent('Decided a')
  })

  it('keeps one chat’s receipts out of another’s', () => {
    useResearchChatCardStore.getState().recordReceipt('chat-2', {
      id: 'x',
      kind: 'claim',
      at: AT,
      decidedAt: AT,
      text: 'Decided elsewhere'
    })
    renderProvider()
    expect(screen.queryByText('Decided elsewhere')).toBeNull()
  })

  it('reads records only while the chat is on screen, and again each time its turn ends', () => {
    const view = renderProvider({ isVisible: false })
    expect(fake.sources.mock.lastCall?.[0]).toMatchObject({ enabled: false, refreshKey: 0 })
    view.again({ isVisible: true, isWorking: true })
    expect(fake.sources.mock.lastCall?.[0]).toMatchObject({ enabled: true, refreshKey: 0 })
    view.again({ isVisible: true, isWorking: false })
    expect(fake.sources.mock.lastCall?.[0]).toMatchObject({ refreshKey: 1 })
    view.again({ isVisible: true, isWorking: true })
    view.again({ isVisible: true, isWorking: false })
    expect(fake.sources.mock.lastCall?.[0]).toMatchObject({ refreshKey: 2 })
  })

  it('asks a page’s chat only about what that page decides', () => {
    useResearchRecords.setState({
      document: {
        ...emptyResearchDocument(),
        conversationHomes: {
          [researchConversationHomeKey('local', 'wt-1', 'chat-1')]: { kind: 'library' }
        }
      }
    })
    renderProvider()
    const scope = fake.sources.mock.lastCall?.[0].scope
    expect([...scope.kinds]).toEqual(['watch', 'watch-parked', 'graph', 'graph-node'])
  })

  it('asks a project chat about everything', () => {
    renderProvider()
    expect(fake.sources.mock.lastCall?.[0].scope.kinds.size).toBe(14)
    expect(fake.sources.mock.lastCall?.[0].chat).toEqual(TEST_CHAT)
  })

  it('asks a subtask chat about nothing: it reports to the chat it came from', () => {
    useResearchRecords.setState({
      document: withResearchChatBranch(
        emptyResearchDocument(),
        { hostId: 'local', workspaceId: 'wt-1' },
        'chat-1',
        {
          parentSessionId: 'root',
          messageNumber: 2,
          createdAt: '2026-12-14T00:00:00Z',
          kind: 'subtask'
        }
      )
    })
    renderProvider()
    expect(fake.sources.mock.lastCall?.[0].scope.kinds.size).toBe(0)
  })
})

describe('researchChatHostRows', () => {
  it('is the same empty list whenever there is nothing to draw', () => {
    expect(researchChatHostRows([], TEST_CHAT)).toBe(researchChatHostRows([], TEST_CHAT))
  })
})
