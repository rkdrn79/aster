// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { emptyResearchDocument } from '../../../../../shared/research/research-records'
import { useResearchRecords } from '../research-records-store'
import { ResearchEmptyChatCards } from './ResearchEmptyChatCards'
import { clearResearchChatCards, registerResearchChatCard } from './research-chat-card-registry'
import { useResearchChatCardStore } from './research-chat-card-store'
import type { ResearchChatCard, ResearchChatCardProps } from './research-chat-card-types'
import { AT } from './research-chat-card.test-support'

// A chat with no messages yet shows the card for a closed chat's kept results above its empty
// state, and only that card: nothing else is read or drawn for a chat that has said nothing.

type FakeState = {
  settings: { researchUiEnabled: boolean }
  scope: { hostId: string; workspacePath: string } | null
}
type SourcesInput = { scope: { kinds: ReadonlySet<string> } }
const fake = vi.hoisted(
  (): { state: FakeState; sources: Mock<(input: SourcesInput) => unknown[]> } => ({
    state: {
      settings: { researchUiEnabled: true },
      scope: { hostId: 'local', workspacePath: '/proj' }
    },
    sources: vi.fn()
  })
)
vi.mock('@/store', () => ({
  useAppStore: (selector: (state: FakeState) => unknown) => selector(fake.state)
}))
vi.mock('../research-workspace-context', () => ({
  selectLibraryScopeKeyParts: (state: FakeState) => state.scope
}))
vi.mock('./use-chat-card-sources', () => ({ useResearchChatCardSources: fake.sources }))
vi.mock('./register-research-chat-cards', () => ({ registerResearchChatCards: () => undefined }))

const parkedCard: ResearchChatCard = {
  id: 'watch-parked:session-closed:3:2026-12-14T08:30:00.000Z',
  kind: 'watch-parked',
  at: AT,
  data: { owner: 'session-closed', ownerName: 'Seed sweep', jobs: 3, runs: 0 }
}

function Probe({ card }: ResearchChatCardProps<'watch-parked'>): React.JSX.Element {
  return <p>Kept results of {card.data.ownerName}</p>
}

function drawEmpty(): void {
  render(
    <ResearchEmptyChatCards sessionId="chat-new" workspaceId="wt-1" isVisible>
      <div data-testid="empty-state">Start a chat</div>
    </ResearchEmptyChatCards>
  )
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
  registerResearchChatCard('watch-parked', Probe)
})
afterEach(cleanup)

describe('a chat with no messages yet', () => {
  it('shows the kept results above its empty state, which stays in the rest of the pane', () => {
    fake.sources.mockReturnValue([parkedCard])
    drawEmpty()
    const cards = document.querySelector('[data-research-empty-chat-cards]')
    expect(cards).not.toBeNull()
    const card = screen.getByText('Kept results of Seed sweep')
    const empty = screen.getByTestId('empty-state')
    expect(card.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('asks the host for this one kind of card and no other', () => {
    drawEmpty()
    const input = fake.sources.mock.calls[0]?.[0]
    expect([...(input?.scope.kinds ?? [])]).toEqual(['watch-parked'])
  })

  it('is just the empty state when nothing is kept, or outside a research project', () => {
    drawEmpty()
    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
    expect(document.querySelector('[data-research-empty-chat-cards]')).toBeNull()

    cleanup()
    fake.state.settings.researchUiEnabled = false
    fake.sources.mockReturnValue([parkedCard])
    drawEmpty()
    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
    expect(screen.queryByText('Kept results of Seed sweep')).toBeNull()
  })
})
