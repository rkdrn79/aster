// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import type { ResearchWatchParkedDecision } from '../../../../../shared/research/research-watch-parked'
import { useAppStore } from '@/store'
import type { Tab } from '../../../../../shared/tab-types'
import { rememberClosedResearchChatName } from '../research-chat-person-name'
import { ResearchChatWatchParkedCard } from './research-chat-card-watch-parked'
import { AT, TEST_CHAT } from './research-chat-card.test-support'
import type { ResearchChatCardOf } from './research-chat-card-types'

// The card a closed chat's kept results show in the project's chat: why, in one sentence, and
// the person's two ways on, each one call to the host that runs the project.

const host = vi.hoisted(() => ({
  decide: vi.fn<(...args: unknown[]) => Promise<ResearchWatchParkedDecision>>(),
  openTab: vi.fn(),
  restoreName: vi.fn()
}))
vi.mock('../research-watch-owner-client', () => ({ decideResearchWatchParked: host.decide }))
vi.mock('../research-hub-chat-tabs', () => ({ openResearchHubChatTab: host.openTab }))
vi.mock('../research-chat-label', () => ({ restoreResearchChatName: host.restoreName }))

const CARD: ResearchChatCardOf<'watch-parked'> = {
  id: 'watch-parked:session-closed:15:2026-12-14T08:30:00.000Z',
  kind: 'watch-parked',
  at: AT,
  data: { owner: 'session-closed', ownerName: 'Method section from merged code', jobs: 15, runs: 0 }
}

function draw(card = CARD, chat = TEST_CHAT) {
  const decided = vi.fn()
  render(<ResearchChatWatchParkedCard card={card} chat={chat} decided={decided} />)
  return decided
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  host.decide.mockReset()
  host.openTab.mockReset()
  host.restoreName.mockReset()
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  useAppStore.setState({ unifiedTabsByWorktree: {} })
})

describe('results kept for a closed chat', () => {
  it('says why in one sentence, naming the chat and how many jobs', () => {
    draw()
    expect(
      screen.getByText(
        'The chat ‘Method section from merged code’ was closed, so the results of 15 jobs could not reach it'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reopen the closed chat and send' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Take over in this chat' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeEnabled()
  })

  it('reopens the closed chat, puts its tab back in the hub, and folds to a receipt', async () => {
    host.decide.mockResolvedValue({
      ok: true,
      action: 'reopen',
      released: 15,
      moved: 0,
      sessionId: 'session-closed'
    })
    const decided = draw()
    fireEvent.click(screen.getByRole('button', { name: 'Reopen the closed chat and send' }))
    await waitFor(() =>
      expect(decided).toHaveBeenCalledWith('Reopened the closed chat and sent its results there')
    )
    expect(host.decide).toHaveBeenCalledWith(
      { hostId: TEST_CHAT.hostId, workspaceId: TEST_CHAT.workspaceId },
      { owner: 'session-closed', action: 'reopen' }
    )
    expect(host.openTab).toHaveBeenCalledWith(
      { hostId: TEST_CHAT.hostId, workspaceId: TEST_CHAT.workspaceId },
      'session-closed'
    )
  })

  it('lets the chat it sits in take over', async () => {
    host.decide.mockResolvedValue({
      ok: true,
      action: 'takeover',
      released: 15,
      moved: 16,
      sessionId: TEST_CHAT.sessionId
    })
    const decided = draw()
    fireEvent.click(screen.getByRole('button', { name: 'Take over in this chat' }))
    await waitFor(() =>
      expect(decided).toHaveBeenCalledWith('This chat took over the closed chat’s watches')
    )
    expect(host.decide).toHaveBeenCalledWith(
      { hostId: TEST_CHAT.hostId, workspaceId: TEST_CHAT.workspaceId },
      { owner: 'session-closed', action: 'takeover', to: TEST_CHAT.sessionId }
    )
    expect(host.openTab).not.toHaveBeenCalled()
  })

  it('says why nothing happened and stays, when the host could not reopen the chat', async () => {
    host.decide.mockResolvedValue({ ok: false, reason: 'chat-gone', message: 'gone' })
    const decided = draw()
    fireEvent.click(screen.getByRole('button', { name: 'Reopen the closed chat and send' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That chat can no longer be opened. Let this chat take over instead.'
    )
    expect(decided).not.toHaveBeenCalled()
  })

  it('in the closed chat itself, opened again another way, offers only to send now', async () => {
    host.decide.mockResolvedValue({
      ok: true,
      action: 'reopen',
      released: 3,
      moved: 0,
      sessionId: TEST_CHAT.sessionId
    })
    const decided = draw(
      { ...CARD, data: { ...CARD.data, owner: TEST_CHAT.sessionId, jobs: 2, runs: 1 } },
      TEST_CHAT
    )
    expect(
      screen.getByText('This chat was closed, so the results of 2 jobs and 1 Run were kept for it')
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Take over in this chat' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Send them now' }))
    await waitFor(() => expect(decided).toHaveBeenCalledWith('Sent the kept results to this chat'))
    expect(host.openTab).not.toHaveBeenCalled()
  })

  it('names the closed chat as the person does, not as its host first called it', async () => {
    rememberClosedResearchChatName('session-closed', 'Seed sweep')
    host.decide.mockResolvedValue({
      ok: true,
      action: 'reopen',
      released: 15,
      moved: 0,
      sessionId: 'session-closed'
    })
    const decided = draw()
    expect(
      screen.getByText(
        'The chat ‘Seed sweep’ was closed, so the results of 15 jobs could not reach it'
      )
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reopen the closed chat and send' }))
    await waitFor(() => expect(decided).toHaveBeenCalled())
    // The host hears the person's name, and the chat comes back under it.
    expect(host.decide).toHaveBeenCalledWith(expect.anything(), {
      owner: 'session-closed',
      action: 'reopen',
      ownerName: 'Seed sweep'
    })
    expect(host.restoreName).toHaveBeenCalledWith(
      TEST_CHAT.workspaceId,
      'session-closed',
      'Seed sweep'
    )
  })

  it("sends the person's name with a takeover too, and prefers a live tab's rename", async () => {
    rememberClosedResearchChatName('session-closed', 'Old name')
    const renamed: Tab = {
      id: 'tab-1',
      entityId: 'session-closed',
      groupId: 'group-1',
      worktreeId: TEST_CHAT.workspaceId,
      contentType: 'agent-session',
      agentSessionAgent: 'claude',
      label: 'Run the seed sweep and then…',
      customLabel: 'Seed sweep',
      color: null,
      sortOrder: 0,
      createdAt: 1
    }
    useAppStore.setState({ unifiedTabsByWorktree: { [TEST_CHAT.workspaceId]: [renamed] } })
    host.decide.mockResolvedValue({
      ok: true,
      action: 'takeover',
      released: 15,
      moved: 16,
      sessionId: TEST_CHAT.sessionId
    })
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Take over in this chat' }))
    await waitFor(() => expect(host.decide).toHaveBeenCalled())
    expect(host.decide).toHaveBeenCalledWith(expect.anything(), {
      owner: 'session-closed',
      action: 'takeover',
      to: TEST_CHAT.sessionId,
      ownerName: 'Seed sweep'
    })
    expect(host.restoreName).not.toHaveBeenCalled()
  })
})
