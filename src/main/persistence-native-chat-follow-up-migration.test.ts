import { closeTestStores, testState, createStore, writeDataFile } from './persistence-test-harness'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { rmSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

vi.mock('electron', () => ({
  app: {
    getPath: () => testState.dir
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plaintext: string) => Buffer.from(`encrypted:${plaintext}`, 'utf-8'),
    decryptString: (ciphertext: Buffer) => {
      const decoded = ciphertext.toString('utf-8')
      if (!decoded.startsWith('encrypted:')) {
        throw new Error('invalid ciphertext')
      }
      return decoded.slice('encrypted:'.length)
    }
  }
}))

vi.mock('./telemetry/client', () => ({ track: vi.fn() }))
vi.mock('./telemetry/cohort-classifier', () => ({
  getCohortAtEmit: () => ({ nth_repo_added: 2 })
}))

function profileWith(settings: Record<string, unknown>): void {
  writeDataFile({
    schemaVersion: 1,
    repos: [],
    worktreeMeta: {},
    settings,
    ui: {},
    githubCache: { pr: {}, issue: {} },
    workspaceSession: {}
  })
}

// Enter now steers a message typed while the agent works into its turn. The retired queue switch
// was saved on for every profile, so a saved `true` is its default, not a choice to carry over.
describe("the chat's follow-up setting on load", () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'orca-test-'))
  })

  afterEach(async () => {
    await closeTestStores()
    rmSync(testState.dir, { recursive: true, force: true })
  })

  it.each([
    ['the retired switch saved on, its default', { nativeChatQueueFollowUps: true }],
    [
      'the retired switch turned off, which sent mid-turn messages at once',
      { nativeChatQueueFollowUps: false }
    ],
    ['no saved follow-up setting at all', {}]
  ])('steers by default with %s, and drops the retired key', async (_label, settings) => {
    profileWith(settings)

    const loaded = (await createStore()).getSettings()

    expect(loaded.nativeChatFollowUpMode).toBe('steer')
    expect(loaded).not.toHaveProperty('nativeChatQueueFollowUps')
  })

  it('keeps queueing for a profile that chose it with the new setting', async () => {
    profileWith({ nativeChatQueueFollowUps: true, nativeChatFollowUpMode: 'queue' })

    expect((await createStore()).getSettings().nativeChatFollowUpMode).toBe('queue')
  })

  it('never takes the retired key back through a settings update', async () => {
    profileWith({})
    const store = await createStore()

    // As an older client of this profile would send it, beside a setting it still has.
    const fromOlderClient = { nativeChatQueueFollowUps: true, nativeChatResumeWorkOnRestart: false }
    store.updateSettings(fromOlderClient)

    expect(store.getSettings()).not.toHaveProperty('nativeChatQueueFollowUps')
    expect(store.getSettings().nativeChatFollowUpMode).toBe('steer')
  })
})
