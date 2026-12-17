// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Tab } from '../../../../shared/tab-types'
import { TooltipProvider } from '@/components/ui/tooltip'

vi.mock('@/store', () => ({
  useAppStore: Object.assign(() => undefined, { getState: () => ({ unifiedTabsByWorktree: {} }) })
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
vi.mock('@/components/native-chat/native-chat-composer-draft-store', () => ({
  appendToNativeChatComposerDraft: vi.fn(),
  structuredAgentSessionDraftScopeKey: (id: string) => id
}))
vi.mock('./research-conversation-delete', () => ({
  useDeleteResearchConversation: () => vi.fn()
}))
vi.mock('./ResearchAgentChatPane', () => ({ researchChatSessionTabs: () => [] }))
vi.mock('./research-records-store', () => ({ useResearchRecords: { getState: () => ({}) } }))
vi.mock('./research-library-store', () => ({ useResearchLibrary: { getState: () => ({}) } }))
vi.mock('./research-conversation-home', () => ({ researchConversationHome: () => ({}) }))
vi.mock('./ResearchChatBranchMenuItem', () => ({ ResearchChatBranchMenuItem: () => null }))
vi.mock('./ResearchChatStatusBadge', () => ({ ResearchChatForkStatus: () => null }))

import { ResearchConversationRow } from './ResearchConversationRow'
import { researchTreeRowLabel } from './ResearchSidebarTreeRow'
import type { ResearchTreeRow } from './research-sidebar-tree'
import { EXPERIMENTS, PROJECTS } from './research-sidebar-tree.fixtures'
import { ResearchHubChatTab } from './ResearchHubChatTab'
import { researchHubStripEntries } from './research-hub-strip-items'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'

afterEach(cleanup)

function sessionTab(agent: string): ResearchChatSessionTab {
  return { ...chatTab(agent), contentType: 'agent-session', agentSessionAgent: agent }
}

function chatTab(agent: string | undefined, over: Partial<Tab> = {}): Tab {
  return {
    id: 'tab-1',
    entityId: 'session-1',
    groupId: 'group-1',
    worktreeId: 'wt-a',
    contentType: 'agent-session',
    label: 'Plan a seed sweep',
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 0,
    ...(agent ? { agentSessionAgent: agent } : {}),
    ...over
  }
}

function renderRow(tab: Tab, contextLabel?: string): HTMLElement {
  render(
    <TooltipProvider>
      <ResearchConversationRow
        tab={tab}
        active={false}
        linkedExperiment={null}
        experiments={[]}
        hostId="local"
        contextLabel={contextLabel}
        onSelect={vi.fn()}
      />
    </TooltipProvider>
  )
  return screen.getByRole('button', { name: /^Plan a seed sweep/ })
}

describe('a chat row wears its agent', () => {
  it.each([
    ['claude', 'Claude'],
    ['codex', 'Codex'],
    ['gemini', 'Gemini'],
    ['pi', 'Pi'],
    ['opencode', 'OpenCode'],
    ['cursor', 'Cursor']
  ])("draws %s's mark in place of the chat bubble and names it", (agent, label) => {
    const button = renderRow(chatTab(agent))
    const mark = button.querySelector(`[data-research-chat-agent="${agent}"]`)
    expect(mark, `a mark for ${agent}`).not.toBeNull()
    expect(mark?.getAttribute('aria-hidden')).toBe('true')
    // One mark, drawn as an image or a glyph, and no generic bubble beside it.
    expect(mark?.querySelector('svg, img')).not.toBeNull()
    expect(button.querySelectorAll('svg.lucide-message-square-text')).toHaveLength(0)
    expect(button.getAttribute('aria-label')).toBe(`Plan a seed sweep, ${label}`)
    expect(button.getAttribute('title')).toBe(`Plan a seed sweep · ${label}`)
  })

  it("uses the Claude mark for Claude and OpenAI's for Codex, which look different", () => {
    const claude = renderRow(chatTab('claude'))
    const claudeMark = claude.querySelector('[data-research-chat-agent]')!.innerHTML
    cleanup()
    const codex = renderRow(chatTab('codex'))
    const codexMark = codex.querySelector('[data-research-chat-agent]')!.innerHTML
    expect(claudeMark).toContain('#D97757')
    expect(codexMark).not.toContain('#D97757')
    expect(codexMark).toContain('currentColor')
  })

  it('keeps the generic bubble when the agent is unknown, and the label as it was', () => {
    for (const agent of [undefined, 'unknown', 'a-provider-this-build-lacks']) {
      cleanup()
      const button = renderRow(chatTab(agent))
      expect(button.querySelector('[data-research-chat-agent]')).toBeNull()
      expect(button.querySelector('svg.lucide-message-square-text')).not.toBeNull()
      expect(button.getAttribute('aria-label')).toBe('Plan a seed sweep')
      expect(button.getAttribute('title')).toBe('Plan a seed sweep')
    }
  })

  it('keeps the terminal glyph for a terminal agent, whatever its tab carries', () => {
    const button = renderRow(chatTab('claude', { contentType: 'terminal' }))
    expect(button.querySelector('[data-research-chat-agent]')).toBeNull()
    expect(button.querySelector('svg.lucide-square-terminal')).not.toBeNull()
  })

  it('puts the agent before the page the chat came from in the tooltip', () => {
    const button = renderRow(chatTab('codex'), 'Writing')
    expect(button.getAttribute('title')).toBe('Plan a seed sweep · Codex · Writing')
    expect(within(button).getByText('Writing')).toBeTruthy()
  })
})

describe('the tree row and the hub tab say the same', () => {
  it('adds the agent to the tree row a screen reader reads, for hub chats and Experiment chats', () => {
    const [project] = PROJECTS
    const placed = {
      level: 2,
      parentId: null,
      expandable: false,
      expanded: false,
      position: 1,
      siblings: 1
    }
    const rowFor = (agent: string | undefined): ResearchTreeRow => ({
      ...placed,
      id: 'chat:a:tab-1',
      kind: 'conversation',
      project,
      conversation: { tab: chatTab(agent) }
    })
    const bound: ResearchTreeRow = {
      ...placed,
      id: 'experiment-chat:a:e1:tab-1',
      kind: 'experiment-chat',
      project,
      experiment: EXPERIMENTS[0],
      conversation: { tab: chatTab('claude') }
    }
    expect(researchTreeRowLabel(rowFor('claude'), undefined)).toBe('Plan a seed sweep, Claude')
    expect(researchTreeRowLabel(bound, undefined)).toBe('Plan a seed sweep, Claude')
    expect(researchTreeRowLabel(rowFor(undefined), undefined)).toBe('Plan a seed sweep')
    expect(researchTreeRowLabel(rowFor('a-provider-this-build-lacks'), undefined)).toBe(
      'Plan a seed sweep'
    )
  })

  it("marks the hub's chat tab with the same agent and names it in the tab", () => {
    const tab = (agent: string) => {
      const session = sessionTab(agent)
      const [entry] = researchHubStripEntries(
        [session.entityId],
        new Map([[session.entityId, session]]),
        {}
      )
      return (
        <ResearchHubChatTab
          entryId={entry.entryId}
          statusTabId={entry.statusTabId}
          icon={entry.icon}
          closeHint="Close the chat"
          title="Plan a seed sweep"
          detail={agent === 'claude' ? 'Claude with opus' : null}
          active
          tabStop
          renaming={false}
          drop={null}
          dragging={false}
          onShow={vi.fn()}
          onClose={vi.fn()}
          onRenamingChange={vi.fn()}
          onRename={vi.fn()}
          onKeyDown={vi.fn()}
          onDragStart={vi.fn()}
          onDragOver={vi.fn()}
          onDrop={vi.fn()}
          onDragEnd={vi.fn()}
        />
      )
    }
    const { container, rerender } = render(tab('claude'))
    const button = screen.getByRole('tab')
    expect(
      button.querySelector(
        '[data-research-chat-agent="claude"] svg, [data-research-chat-agent="claude"] img'
      )
    ).not.toBeNull()
    expect(button.getAttribute('aria-label')).toBe('Plan a seed sweep, Claude with opus')
    expect(button.getAttribute('title')).toBe('Plan a seed sweep · Claude with opus')
    rerender(tab('a-provider-this-build-lacks'))
    expect(container.querySelector('[data-research-chat-agent]')).toBeNull()
    expect(container.querySelector('svg.lucide-message-square-text')).not.toBeNull()
  })
})
