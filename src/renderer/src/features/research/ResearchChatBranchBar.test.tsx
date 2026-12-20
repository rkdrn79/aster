// @vitest-environment happy-dom
// The branch line over a chat opens its parent or a branch even when that chat has no tab here (it
// was closed, or a page or worker started it): through its host's reveal, as a reopen does, and
// the same in a research pane, which binds it to the pane's subject. It never says "closed".
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  // Shows the chat as its host's tab arrives, as the real opener does.
  revealing: vi.fn(async (_scope: unknown, id: string, show: (id: string) => unknown) => {
    show(id)
    return true
  }),
  openHere: vi.fn(() => true),
  toast: Object.assign(vi.fn(), { error: vi.fn(), message: vi.fn() })
}))

vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('./research-chat-open-revealing', () => ({ openResearchChatRevealing: mocks.revealing }))
vi.mock('./research-chat-branch-run', () => ({ openResearchChatHere: mocks.openHere }))
vi.mock('@/runtime/structured-agent-session-owner', () => ({
  executionHostIdForStructuredTarget: () => 'runtime:gpu'
}))
vi.mock('./use-research-chat-branch-lineage', () => ({
  useResearchChatBranchLineage: () => ({
    parent: {
      sessionId: 'parent-chat',
      label: 'Ablations',
      shortLabel: 'Ablations',
      depth: 0,
      kind: null,
      messageNumber: 4,
      copiedAs: 'branch'
    },
    branches: [],
    family: []
  })
}))
vi.mock('./ResearchChatStatusBadge', () => ({ ResearchChatStatusBadge: () => null }))

const { ResearchChatBranchBar } = await import('./ResearchChatBranchBar')
const { useResearchPaneBranchNavigation } = await import('./ResearchChatBranchSwitcher')

const SCOPE = { hostId: 'runtime:gpu', workspaceId: 'ws-1' }

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('ResearchChatBranchBar', () => {
  it('opens a parent with no tab here through its host, where chats open', async () => {
    render(
      <ResearchChatBranchBar
        sessionId="branch-1"
        target={{ kind: 'environment', environmentId: 'gpu' }}
        workspaceId="ws-1"
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ablations' }))
    expect(mocks.revealing).toHaveBeenCalledWith(SCOPE, 'parent-chat', expect.any(Function))
    // Once it has its tab, it opens where chats open here.
    expect(mocks.openHere).toHaveBeenCalledWith(SCOPE, 'parent-chat')
    expect(mocks.toast.error).not.toHaveBeenCalled()
  })
})

describe('useResearchPaneBranchNavigation', () => {
  it("publishes a relative again before binding it to the pane's subject", () => {
    const bind = vi.fn()
    const { result } = renderHook(() => useResearchPaneBranchNavigation(SCOPE, bind))
    expect(result.current.switcher).toBe(true)
    result.current.open('closed-branch')
    expect(mocks.revealing).toHaveBeenCalledWith(SCOPE, 'closed-branch', bind)
    expect(bind).toHaveBeenCalledWith('closed-branch')
  })
})
