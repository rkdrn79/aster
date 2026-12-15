// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const files = vi.hoisted(() => new Map<string, string>())
const launch = vi.hoisted(() => vi.fn())

const hostStarts = vi.hoisted(() => vi.fn(async () => false))
const toastError = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { error: toastError } }))
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({ unifiedTabsByWorktree: {}, settings: { defaultTuiAgent: 'claude' } })
  }
}))
vi.mock('./research-records-store', () => ({
  useResearchRecords: { getState: () => ({ document: null }) }
}))
vi.mock('./research-figure-reference-library', () => ({
  currentFigurePromptModes: () => ({ careful: true })
}))
vi.mock('./ResearchAgentChatPane', () => ({
  researchChatSessionTabs: () => []
}))
// The art director is a worker on the Figures chain (Model by work); the launch itself is the stub.
vi.mock('./research-worker-launch', () => ({ launchRoutedResearchChat: launch }))
// Whether the host that owns the project starts art directors itself (research-figure-critic-host).
vi.mock('./research-figure-critic-host', () => ({
  HOST_START_GRACE_MS: 45_000,
  hostStartsArtDirectors: hostStarts
}))
vi.mock('./research-project-files', () => ({
  projectOwnerKey: (owner: { hostId: string; workspaceId: string }) =>
    JSON.stringify([owner.hostId, owner.workspaceId]),
  listProjectDirectory: async (_owner: unknown, folder: string) => {
    const names = [...files.keys()]
      .filter(
        (path) => path.startsWith(`${folder}/`) && !path.slice(folder.length + 1).includes('/')
      )
      .map((path) => path.slice(folder.length + 1))
    return names.length
      ? names.map((name) => ({ name, isDirectory: false, isSymlink: false }))
      : null
  },
  readProjectText: async (_owner: unknown, path: string) => {
    const text = files.get(path)
    if (text === undefined) {
      throw new Error(`ENOENT ${path}`)
    }
    return text
  },
  writeProjectText: async (_owner: unknown, path: string, text: string) => {
    files.set(path, text)
  },
  deleteProjectPath: async (_owner: unknown, path: string) => {
    files.delete(path)
  }
}))

import { criticAnswersWant, figuresWantingCritic } from './research-figure-careful'
import { startWantedFigureCritic } from './research-figure-critic'

const owner = { hostId: 'ssh:alpha', workspaceId: 'w1', workspacePath: '/p' }
const target = { owner, folder: '.aster/figures', slug: 'method-overview' }
const ASK = '2026-12-14T06:00:00.000Z'
const RECORD = '.aster/figures/.careful/method-overview.json'
const CRITIC = '.aster/figures/.careful/method-overview.critic.json'
const ERROR = '.aster/figures/.careful/method-overview.critic-error.json'

beforeEach(() => {
  files.clear()
  hostStarts.mockReset()
  hostStarts.mockResolvedValue(false)
  launch.mockReset()
  launch.mockResolvedValue({ sessionId: 'chat-9', agent: 'claude' })
})

describe('an art director an agent asked for', () => {
  it('is started with no page open, and the file says which ask it answers', async () => {
    files.set(RECORD, JSON.stringify({ wantCritic: ASK, rounds: 3 }))
    await startWantedFigureCritic(target)
    expect(launch).toHaveBeenCalledTimes(1)
    expect(launch.mock.calls[0][0]).toMatchObject({
      hostId: 'ssh:alpha',
      workspaceId: 'w1',
      agent: 'claude',
      activate: false,
      // The renderer's window may be a project window with no main window to route through.
      startHereIfNoMainWindow: true
    })
    expect(JSON.parse(files.get(CRITIC) ?? '{}')).toMatchObject({
      address: 'orca_session_id:chat-9',
      agent: 'claude',
      served: ASK
    })
    expect(files.has(ERROR)).toBe(false)
  })

  it('is not started again once its chat answers the ask, even when the clocks disagree', async () => {
    files.set(RECORD, JSON.stringify({ wantCritic: ASK }))
    files.set(
      CRITIC,
      JSON.stringify({
        address: 'orca_session_id:chat-1',
        agent: 'claude',
        startedAt: '2026-12-14T05:50:00.000Z',
        served: ASK
      })
    )
    await startWantedFigureCritic(target)
    expect(launch).not.toHaveBeenCalled()
  })

  it('is started anew for a newer ask, replacing the chat that ended', async () => {
    files.set(RECORD, JSON.stringify({ wantCritic: '2026-12-14T07:00:00.000Z' }))
    files.set(
      CRITIC,
      JSON.stringify({
        address: 'orca_session_id:chat-1',
        agent: 'claude',
        startedAt: '2026-12-14T06:01:00.000Z',
        served: ASK
      })
    )
    await startWantedFigureCritic(target)
    expect(launch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(files.get(CRITIC) ?? '{}').address).toBe('orca_session_id:chat-9')
  })

  it('does nothing for a figure nobody asked about', async () => {
    files.set(RECORD, JSON.stringify({ wantCritic: null }))
    await startWantedFigureCritic(target)
    expect(launch).not.toHaveBeenCalled()
  })

  it('says why it could not start, once, so the agent is told rather than left waiting', async () => {
    files.set(RECORD, JSON.stringify({ wantCritic: ASK }))
    launch.mockResolvedValue({ error: 'no Claude is set up on this host' })
    await startWantedFigureCritic(target)
    expect(JSON.parse(files.get(ERROR) ?? '{}')).toMatchObject({
      wantCritic: ASK,
      message: 'The art director could not start: no Claude is set up on this host'
    })
    expect(files.has(CRITIC)).toBe(false)
    expect(toastError).toHaveBeenCalledWith(
      'The art director could not start: no Claude is set up on this host'
    )
    // The failed ask is not found again by a scan: no retry loop every few seconds.
    expect(await figuresWantingCritic(owner, '.aster/figures')).toEqual([])
    // A new ask is.
    files.set(RECORD, JSON.stringify({ wantCritic: '2026-12-14T07:00:00.000Z' }))
    expect(await figuresWantingCritic(owner, '.aster/figures')).toEqual(['method-overview'])
  })

  it('leaves an ask from long ago unstarted when Aster finds it on a scan', async () => {
    const old = new Date(Date.now() - 3 * 3600_000).toISOString()
    files.set(RECORD, JSON.stringify({ wantCritic: old }))
    expect(await figuresWantingCritic(owner, '.aster/figures')).toEqual(['method-overview'])
    expect(await figuresWantingCritic(owner, '.aster/figures', { newerThanMs: 3600_000 })).toEqual(
      []
    )
    files.set(RECORD, JSON.stringify({ wantCritic: new Date().toISOString() }))
    expect(await figuresWantingCritic(owner, '.aster/figures', { newerThanMs: 3600_000 })).toEqual([
      'method-overview'
    ])
  })

  it('clears an earlier failure when the start works', async () => {
    files.set(RECORD, JSON.stringify({ wantCritic: ASK }))
    files.set(ERROR, JSON.stringify({ wantCritic: ASK, message: 'old', at: 't' }))
    await startWantedFigureCritic(target)
    expect(files.has(ERROR)).toBe(false)
  })
})

describe('an art director the host owns', () => {
  beforeEach(() => {
    hostStarts.mockResolvedValue(true)
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is left to the host: this window starts nothing while the host can', async () => {
    files.set(RECORD, JSON.stringify({ wantCritic: ASK }))
    await startWantedFigureCritic(target)
    expect(launch).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(launch).not.toHaveBeenCalled()
  })

  it('stays out when the host answered the ask within the grace', async () => {
    files.set(RECORD, JSON.stringify({ wantCritic: ASK }))
    await startWantedFigureCritic(target)
    files.set(
      CRITIC,
      JSON.stringify({
        address: 'orca_session_id:host-1',
        agent: 'codex',
        startedAt: '2026-12-14T06:00:20.000Z',
        served: ASK
      })
    )
    await vi.advanceTimersByTimeAsync(60_000)
    expect(launch).not.toHaveBeenCalled()
  })

  it('stays out when the host said why it could not, which the agent is told', async () => {
    files.set(RECORD, JSON.stringify({ wantCritic: ASK }))
    await startWantedFigureCritic(target)
    files.set(
      ERROR,
      JSON.stringify({ wantCritic: ASK, message: 'chain used up', at: '2026-12-14T06:00:30.000Z' })
    )
    await vi.advanceTimersByTimeAsync(60_000)
    expect(launch).not.toHaveBeenCalled()
  })

  it('starts the art director itself only when the host did nothing for the ask after the grace', async () => {
    files.set(RECORD, JSON.stringify({ wantCritic: ASK }))
    await startWantedFigureCritic(target)
    await vi.advanceTimersByTimeAsync(46_000)
    expect(launch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(files.get(CRITIC) ?? '{}')).toMatchObject({ served: ASK })
  })

  it('does not start one for an ask that a newer ask replaced meanwhile', async () => {
    files.set(RECORD, JSON.stringify({ wantCritic: ASK }))
    await startWantedFigureCritic(target)
    files.set(RECORD, JSON.stringify({ wantCritic: '2026-12-14T07:00:00.000Z' }))
    await vi.advanceTimersByTimeAsync(46_000)
    expect(launch).not.toHaveBeenCalled()
  })
})

describe('which critic answers which ask', () => {
  it('compares the ask the chat served, and times only for a file from before that', () => {
    const served = { address: 'orca_session_id:a', agent: 'claude', startedAt: '1', served: ASK }
    expect(criticAnswersWant(served, ASK)).toBe(true)
    expect(criticAnswersWant(served, '2026-12-15T00:00:00.000Z')).toBe(false)
    const old = {
      address: 'orca_session_id:a',
      agent: 'claude',
      startedAt: '2026-12-14T06:30:00.000Z'
    }
    expect(criticAnswersWant(old, ASK)).toBe(true)
    expect(criticAnswersWant(old, '2026-12-14T07:00:00.000Z')).toBe(false)
    expect(criticAnswersWant(null, ASK)).toBe(false)
  })
})
