// A chat start from a project window goes through the main window, which owns the tabs. A worker
// nobody watches (the art director) may instead start from the project window that runs the figure
// renderer when the main window is closed, which is when no other window can.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RESEARCH_WINDOW_MAIN_UNAVAILABLE } from '../../../../shared/research-page-window'

const surfaceTarget = vi.hoisted(() => vi.fn())
const throughMain = vi.hoisted(() => vi.fn())
const launchInTab = vi.hoisted(() => vi.fn())
const nameChat = vi.hoisted(() => vi.fn())

vi.mock('@/store', () => ({ useAppStore: { getState: () => ({}) } }))
vi.mock('@/lib/launch-agent-in-new-tab', () => ({ launchAgentInNewTab: launchInTab }))
vi.mock('@/lib/agent-session-launch-plan', () => ({ planAgentSessionLaunch: vi.fn() }))
vi.mock('./research-window-surface', () => ({ researchWindowSurfaceTarget: surfaceTarget }))
vi.mock('./research-window-chat-launch', () => ({
  launchResearchChatThroughMainWindow: throughMain
}))
vi.mock('./research-chat-label', () => ({ nameResearchChat: nameChat }))

import { launchResearchChat } from './research-chat-launch'

const windowTarget = { page: 'research-figures' as const, workspaceId: 'wt-1', hostId: 'local' }
const input = {
  hostId: 'local',
  workspaceId: 'wt-1',
  agent: 'claude' as const,
  prompt: 'Be the art director',
  label: 'Art director · Pipeline',
  activate: false as const
}

beforeEach(() => {
  surfaceTarget.mockReset()
  throughMain.mockReset()
  launchInTab.mockReset()
  nameChat.mockReset()
  launchInTab.mockReturnValue({
    structuredSettlement: Promise.resolve({ kind: 'structured', sessionId: 'chat-local' })
  })
})

describe('launchResearchChat from a project window', () => {
  it('goes through the main window and stays there when it answers', async () => {
    surfaceTarget.mockReturnValue(windowTarget)
    throughMain.mockResolvedValue({ sessionId: 'chat-main' })

    await expect(launchResearchChat({ ...input, startHereIfNoMainWindow: true })).resolves.toEqual({
      sessionId: 'chat-main'
    })
    expect(throughMain).toHaveBeenCalledWith(
      windowTarget,
      expect.objectContaining({ agent: 'claude' })
    )
    expect(launchInTab).not.toHaveBeenCalled()
  })

  it('keeps a start the main window refused for its own reasons, without starting it here', async () => {
    surfaceTarget.mockReturnValue(windowTarget)
    throughMain.mockResolvedValue({ error: 'no host' })

    await expect(launchResearchChat({ ...input, startHereIfNoMainWindow: true })).resolves.toEqual({
      error: 'no host'
    })
    expect(launchInTab).not.toHaveBeenCalled()
  })

  it('starts the art director from this window when the main window is closed', async () => {
    surfaceTarget.mockReturnValue(windowTarget)
    throughMain.mockResolvedValue({ error: RESEARCH_WINDOW_MAIN_UNAVAILABLE })

    await expect(launchResearchChat({ ...input, startHereIfNoMainWindow: true })).resolves.toEqual({
      sessionId: 'chat-local'
    })
    expect(launchInTab).toHaveBeenCalledWith(
      expect.objectContaining({
        agent: 'claude',
        worktreeId: 'wt-1',
        activate: false,
        prompt: 'Be the art director',
        requestedSurface: 'chat'
      })
    )
    expect(nameChat).toHaveBeenCalledWith('wt-1', expect.anything(), 'Art director · Pipeline')
  })

  it('tells the person to open the main window for a chat they started, as before', async () => {
    surfaceTarget.mockReturnValue(windowTarget)
    throughMain.mockResolvedValue({ error: RESEARCH_WINDOW_MAIN_UNAVAILABLE })

    await expect(launchResearchChat(input)).resolves.toEqual({
      error: RESEARCH_WINDOW_MAIN_UNAVAILABLE
    })
    expect(launchInTab).not.toHaveBeenCalled()
  })

  it('still reports a local start that did not become ready', async () => {
    surfaceTarget.mockReturnValue(windowTarget)
    throughMain.mockResolvedValue({ error: RESEARCH_WINDOW_MAIN_UNAVAILABLE })
    launchInTab.mockReturnValue({
      structuredSettlement: Promise.resolve({ kind: 'terminal' })
    })

    await expect(launchResearchChat({ ...input, startHereIfNoMainWindow: true })).resolves.toEqual({
      error: 'The agent chat did not become ready. Choose an existing chat or retry.'
    })
  })
})

describe('launchResearchChat in the main window', () => {
  it('starts the chat here and never asks another window', async () => {
    surfaceTarget.mockReturnValue(null)

    await expect(launchResearchChat({ ...input, startHereIfNoMainWindow: true })).resolves.toEqual({
      sessionId: 'chat-local'
    })
    expect(throughMain).not.toHaveBeenCalled()
  })
})
