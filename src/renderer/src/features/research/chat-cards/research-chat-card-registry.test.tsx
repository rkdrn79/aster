// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  clearResearchChatCards,
  hasResearchChatCard,
  registerResearchChatCard,
  renderResearchChatCard
} from './research-chat-card-registry'
import type { ResearchChatCard, ResearchChatCardProps } from './research-chat-card-types'
import { AT, TEST_CHAT, testClaim, testWatch } from './research-chat-card.test-support'

const claimCard: ResearchChatCard = {
  id: 'claim:c3',
  kind: 'claim',
  at: AT,
  data: { claim: testClaim() }
}
const watchCard: ResearchChatCard = {
  id: 'watch:w-1',
  kind: 'watch',
  at: AT,
  data: {
    watch: testWatch('failed'),
    firedAt: '2026-12-14T08:30:00.000Z',
    condition: 'failed',
    reason: null
  }
}

function ClaimProbe({ card, chat, decided }: ResearchChatCardProps<'claim'>): React.JSX.Element {
  return (
    <button type="button" onClick={() => decided('Done')}>
      {card.data.claim.text} in {chat.sessionId}
    </button>
  )
}

beforeEach(clearResearchChatCards)
afterEach(cleanup)

describe('research chat card registry', () => {
  it('draws a card with the component registered for its kind', () => {
    registerResearchChatCard('claim', ClaimProbe)
    expect(hasResearchChatCard('claim')).toBe(true)
    render(<>{renderResearchChatCard(claimCard, TEST_CHAT, () => undefined)}</>)
    expect(screen.getByRole('button').textContent).toBe(`${testClaim().text} in chat-1`)
  })

  it('hands the component the way to decide, which is how a card becomes a receipt', () => {
    registerResearchChatCard('claim', ClaimProbe)
    const receipts: string[] = []
    render(<>{renderResearchChatCard(claimCard, TEST_CHAT, (text) => receipts.push(text))}</>)
    screen.getByRole('button').click()
    expect(receipts).toEqual(['Done'])
  })

  it('draws nothing for a kind nobody registered', () => {
    registerResearchChatCard('claim', ClaimProbe)
    expect(hasResearchChatCard('watch')).toBe(false)
    expect(renderResearchChatCard(watchCard, TEST_CHAT, () => undefined)).toBeNull()
  })

  it('registering a kind again replaces how it draws', () => {
    registerResearchChatCard('claim', ClaimProbe)
    registerResearchChatCard('claim', () => <p>Second way</p>)
    render(<>{renderResearchChatCard(claimCard, TEST_CHAT, () => undefined)}</>)
    expect(screen.getByText('Second way')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
