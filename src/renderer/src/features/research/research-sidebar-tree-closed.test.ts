import { describe, expect, it, vi } from 'vitest'

// The sidebar's Chats list shows the open chats the hub's strip shows, and a folded Closed row
// after them: a click on a closed chat opens it again.

vi.mock('@/store', () => ({ useAppStore: { getState: () => ({}) } }))

const { buildResearchTreeRows } = await import('./research-sidebar-tree')
const { researchTreeRowLabel } = await import('./ResearchSidebarTreeRow')
const { researchTreeKeyAction } = await import('./research-sidebar-tree-keys')
const { PROJECTS, chat } = await import('./research-sidebar-tree.fixtures')
import type { ResearchTreeSource } from './research-sidebar-tree'
import type { ResearchHubClosedChat } from './research-hub-open-chats'

const CLOSED: ResearchHubClosedChat[] = [
  { sessionId: 's-new', name: 'Seed sweep', agent: 'codex' },
  { sessionId: 's-old', name: null, agent: null }
]

function source(over: Partial<ResearchTreeSource> = {}): ResearchTreeSource {
  return {
    projects: PROJECTS,
    activeProjectKey: 'a',
    pinnedProjectKey: 'a',
    withHome: false,
    canCreateExperiments: true,
    overrides: {},
    conversations: () => [chat('open-1', 'Method draft')],
    closedChats: () => CLOSED,
    experiments: () => [],
    ...over
  }
}

describe('Closed under Chats', () => {
  it('follows the open chats as one folded row with its count', () => {
    const rows = buildResearchTreeRows(source())
    const kinds = rows.map((row) => row.kind)
    expect(kinds.slice(0, 3)).toEqual(['chats', 'conversation', 'chats-closed'])
    const closed = rows.find((row) => row.kind === 'chats-closed')
    expect(closed).toMatchObject({ count: 2, expanded: false, expandable: true, level: 2 })
    expect(rows.some((row) => row.kind === 'closed-chat')).toBe(false)
    expect(closed && researchTreeRowLabel(closed, undefined)).toBe('Closed, 2 chats')
  })

  it('unfolds to the closed chats, newest first, by the names they had', () => {
    const rows = buildResearchTreeRows(source({ overrides: { 'chats-closed:a': true } }))
    const closed = rows.filter((row) => row.kind === 'closed-chat')
    expect(closed.map((row) => row.id)).toEqual(['closed-chat:a:s-new', 'closed-chat:a:s-old'])
    expect(closed.map((row) => researchTreeRowLabel(row, undefined))).toEqual([
      'Reopen Seed sweep, Codex',
      'Reopen Closed chat'
    ])
    expect(closed[0]).toMatchObject({ level: 3, parentId: 'chats-closed:a' })
    // Enter on a closed chat asks to open it again.
    expect(researchTreeKeyAction(rows, 'closed-chat:a:s-new', 'Enter')).toEqual({
      kind: 'activate',
      id: 'closed-chat:a:s-new'
    })
  })

  it('lets Chats unfold when every chat is closed', () => {
    const rows = buildResearchTreeRows(source({ conversations: () => [] }))
    expect(rows[0]).toMatchObject({ kind: 'chats', count: 0, expandable: true, expanded: true })
    expect(rows[1].kind).toBe('chats-closed')
  })

  it('shows no Closed row while nothing was closed', () => {
    const rows = buildResearchTreeRows(source({ closedChats: () => [] }))
    expect(rows.some((row) => row.kind === 'chats-closed')).toBe(false)
  })
})
