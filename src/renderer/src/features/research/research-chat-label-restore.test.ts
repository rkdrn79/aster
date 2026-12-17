import { beforeEach, describe, expect, it, vi } from 'vitest'

// A chat opened again gets back the name its person gave it, even when the host's own title
// happens to read the same for now: the host may change its title later.

type StoreTab = { id: string; entityId: string; label: string; customLabel: string | null }
const store = vi.hoisted(() => {
  const holder: { tabs: StoreTab[] } = { tabs: [] }
  return Object.assign(holder, { rename: vi.fn() })
})
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      unifiedTabsByWorktree: { 'wt-1': store.tabs },
      setTabCustomTitle: store.rename
    }),
    subscribe: () => () => undefined
  }
}))

const { restoreResearchChatName } = await import('./research-chat-label')

beforeEach(() => {
  store.rename.mockReset()
  store.tabs = [{ id: 'tab-b', entityId: 'b', label: 'Seed sweep', customLabel: null }]
})

describe("restoring a reopened chat's name", () => {
  it("gives a person's rename back though the host title reads the same for now", async () => {
    await restoreResearchChatName('wt-1', 'b', 'Seed sweep', { renamed: true })
    expect(store.rename).toHaveBeenCalledWith('tab-b', 'Seed sweep', { recordInteraction: false })
  })

  it('lets a name the chat got on its own keep following its host', async () => {
    await restoreResearchChatName('wt-1', 'b', 'Seed sweep')
    expect(store.rename).not.toHaveBeenCalled()
  })

  it('keeps a name the tab has already', async () => {
    store.tabs = [{ id: 'tab-b', entityId: 'b', label: 'x', customLabel: 'Newer name' }]
    await restoreResearchChatName('wt-1', 'b', 'Seed sweep', { renamed: true })
    expect(store.rename).not.toHaveBeenCalled()
  })
})
