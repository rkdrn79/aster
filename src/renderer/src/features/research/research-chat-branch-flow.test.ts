// "Branch here" end to end on the client, for Codex and Claude alike: the host's copy is taken over
// by a new chat, which is the person's own (a hub tab, listed under Chats) and opens; a copy that
// could not be made says who refused, with the CLI's version when it named one, and never that the
// chat is closed.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import ko from '@/i18n/locales/ko.json'
import {
  emptyResearchDocument,
  type ResearchDocument
} from '../../../../shared/research/research-records'

const state = vi.hoisted(
  (): { strip: string[] | undefined; document: ResearchDocument | null } => ({
    strip: undefined,
    document: null
  })
)
const mocks = vi.hoisted(() => ({
  support: vi.fn(),
  prepare: vi.fn(),
  launch: vi.fn(),
  waitForTab: vi.fn(async () => {}),
  revealing: vi.fn(async () => true),
  openTab: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() })
}))

vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/store', () => ({ useAppStore: { getState: () => ({ unifiedTabsByWorktree: {} }) } }))
vi.mock('@/runtime/structured-agent-session-branch-client', () => ({
  structuredAgentSessionBranchSupport: mocks.support,
  prepareStructuredAgentSessionBranch: mocks.prepare
}))
vi.mock('./research-chat-launch', () => ({ launchResearchChat: mocks.launch }))
vi.mock('./research-window-chat-launch', () => ({ waitForChatTab: mocks.waitForTab }))
vi.mock('./research-chat-open-revealing', () => ({ openResearchChatRevealing: mocks.revealing }))
vi.mock('./research-hub-chat-tabs', () => ({
  researchHubChatTabList: () => state.strip,
  openResearchHubChatTab: mocks.openTab
}))
vi.mock('./research-records-store', () => ({
  useResearchRecords: {
    getState: () => ({
      document: state.document,
      load: async () => {},
      update: async (change: (document: ResearchDocument) => ResearchDocument) => {
        state.document = change(state.document!)
      }
    })
  }
}))

const { runResearchChatBranch } = await import('./research-chat-branch-actions')

const source = (agent: 'codex' | 'claude') => ({
  hostId: 'runtime:gpu',
  workspaceId: 'ws-1',
  sessionId: 'chat-1',
  agent,
  label: 'Ablations',
  target: { kind: 'environment' as const, environmentId: 'gpu' }
})
const AT_REPLY = { at: 'through' as const, beforeItemId: 'm3' }

beforeEach(async () => {
  vi.clearAllMocks()
  await i18n.changeLanguage('en')
  state.document = emptyResearchDocument()
  state.strip = ['chat-1']
  mocks.support.mockResolvedValue('supported')
  mocks.prepare.mockResolvedValue({ ok: true, providerSessionId: 'thread-copy', keptMessages: 4 })
  mocks.launch.mockResolvedValue({ sessionId: 'branch-1' })
})

describe.each(['codex', 'claude'] as const)('Branch here, %s', (agent) => {
  it('adopts the copy in a new chat that becomes a hub tab and opens', async () => {
    const open = vi.fn()
    expect(await runResearchChatBranch(source(agent), AT_REPLY, open)).toBe('branch-1')
    expect(mocks.launch).toHaveBeenCalledWith(
      expect.objectContaining({ agent, resumeFrom: { providerSessionId: 'thread-copy' } })
    )
    // The person's own chat: it joins the strip (and so Chats) before it is even shown.
    expect(mocks.openTab).toHaveBeenCalledWith(source(agent), 'branch-1')
    expect(open).toHaveBeenCalledWith('branch-1')
    expect(mocks.toast.error).not.toHaveBeenCalled()
  })

  it('opens the branch through its host when no surface opens it itself', async () => {
    await runResearchChatBranch(source(agent), AT_REPLY)
    expect(mocks.revealing).toHaveBeenCalledWith(source(agent), 'branch-1', expect.any(Function))
  })
})

describe('copies of other chats', () => {
  it("keeps a page chat's branch with its page, off the hub's tabs", async () => {
    state.strip = ['another-chat']
    await runResearchChatBranch(source('codex'), AT_REPLY, vi.fn())
    expect(mocks.openTab).not.toHaveBeenCalled()
  })

  it('leaves a fork as a tab that waits, with a notice that opens it', async () => {
    await runResearchChatBranch(source('codex'), AT_REPLY, vi.fn(), { kind: 'fork' })
    expect(mocks.openTab).toHaveBeenCalledWith(source('codex'), 'branch-1')
    expect(mocks.toast).toHaveBeenCalledWith('Forked to Ablations (fork 2)', {
      action: { label: 'Open', onClick: expect.any(Function) }
    })
  })
})

describe('when no copy is made', () => {
  const failWith = async (): Promise<string> => {
    expect(await runResearchChatBranch(source('codex'), AT_REPLY, vi.fn())).toBeNull()
    expect(mocks.openTab).not.toHaveBeenCalled()
    const message = String(mocks.toast.error.mock.calls.at(-1)?.[0])
    expect(message).not.toMatch(/closed|닫혀/)
    return message
  }

  it('names Codex and its version when Codex refused the copy', async () => {
    mocks.prepare.mockResolvedValue({
      ok: false,
      reason: 'provider-refused',
      providerVersion: '0.179.0'
    })
    expect(await failWith()).toBe(
      "Codex couldn't copy this chat (version 0.179.0). Nothing was changed."
    )
  })

  it('says so in Korean', async () => {
    i18n.addResourceBundle('ko', 'translation', ko, true, true)
    await i18n.changeLanguage('ko')
    mocks.prepare.mockResolvedValue({
      ok: false,
      reason: 'provider-refused',
      providerVersion: '0.179.0'
    })
    expect(await failWith()).toBe(
      'Codex가 이 대화를 복사하지 못했어요 (버전 0.179.0). 바뀐 건 없어요.'
    )
    mocks.prepare.mockResolvedValue({
      ok: false,
      reason: 'unsupported',
      providerVersion: '0.120.0'
    })
    expect(await failWith()).toBe(
      '이 서버의 Codex는 대화를 복사할 수 없어요 (버전 0.120.0). 서버의 Codex를 업데이트해 주세요.'
    )
    mocks.support.mockResolvedValue('unreachable')
    expect(await failWith()).toBe('서버가 연결되어 있지 않아요. 연결되면 다시 해 보세요.')
  })

  it('tells a disconnected server from one that needs an update', async () => {
    mocks.support.mockResolvedValue('unreachable')
    expect(await failWith()).toBe("The server isn't connected. Try again once it is.")
    mocks.support.mockResolvedValue('unsupported')
    expect(await failWith()).toBe('Update Aster on this server to branch its chats.')
    expect(mocks.prepare).not.toHaveBeenCalled()
  })

  it('says the copy was made but its chat did not start', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.launch.mockResolvedValue({ error: 'The agent chat did not become ready.' })
    expect(await failWith()).toBe(
      "The copy was made, but its new chat didn't start. This chat is unchanged."
    )
  })
})
