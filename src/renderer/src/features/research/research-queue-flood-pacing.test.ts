// @vitest-environment happy-dom

// The research views that filled a server's call queue: the Figures list (a stat per listed file
// every pass), Results rows (a config read per Run) and the polls that follow agent writes.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const files = vi.hoisted(() => ({
  tree: new Map<string, string[]>(),
  inFlight: 0,
  peak: 0,
  busy: new Set<string>(),
  textReads: new Array<string>(),
  failText: new Set<string>()
}))

async function measured<T>(work: () => T): Promise<T> {
  files.inFlight += 1
  files.peak = Math.max(files.peak, files.inFlight)
  await new Promise((resolve) => setTimeout(resolve, 1))
  files.inFlight -= 1
  return work()
}

vi.mock('./research-project-files', () => ({
  listProjectDirectory: async (_owner: unknown, folder: string) =>
    files.tree.get(folder)?.map((name) => ({ name, isDirectory: false })) ?? null,
  projectFileSignature: (_owner: unknown, path: string) =>
    measured(() => {
      if (files.busy.has(path)) {
        throw new Error('Remote runtime call queue is full; retry after current calls finish.')
      }
      const folder = path.slice(0, path.lastIndexOf('/'))
      if (!files.tree.get(folder)?.includes(path.slice(folder.length + 1))) {
        throw new Error(`ENOENT ${path}`)
      }
      return { signature: `2:${path.length}`, mtime: 2 }
    }),
  readProjectText: async (_owner: unknown, path: string) => {
    throw new Error(`ENOENT ${path}`)
  },
  writeProjectText: async () => undefined,
  isMissingProjectFile: (error: unknown) => String(error).includes('ENOENT')
}))

vi.mock('./research-file-reader', () => ({
  readResearchTextFile: (_run: unknown, path: string) =>
    measured(() => {
      files.textReads.push(path)
      if (files.failText.has(path)) {
        throw new Error('busy')
      }
      return JSON.stringify({ lr: 0.1, seed: path.length })
    })
}))

import { readFigureListing } from './research-figure-listing'
import { forgetConfigSeedKeysForTests, readConfigSeedKeys } from './research-config-seed-keys'
import { researchPollInterval, startResearchPacedPoll } from './research-paced-poll'

const owner = { hostId: 'runtime:server-a', workspaceId: 'w', workspacePath: '/p' }

beforeEach(() => {
  files.tree.clear()
  files.busy.clear()
  files.failText.clear()
  files.textReads.length = 0
  files.inFlight = 0
  files.peak = 0
  forgetConfigSeedKeysForTests()
})

describe('the Figures list on a server', () => {
  it('stats its files a few at a time and keeps a signature the busy host could not give', async () => {
    const pngs = Array.from({ length: 120 }, (_, index) => `fig${index}.png`)
    files.tree.set('.aster/figures', [])
    files.tree.set('paper/figures', pngs)
    files.busy.add('paper/figures/fig7.png')

    const snapshot = await readFigureListing(
      owner,
      { work: '.aster/figures', paper: 'paper/figures' },
      'paper/main.tex',
      { 'paper/figures/fig7.png': '1:old', 'paper/figures/fig8.png': '1:old' }
    )

    expect(files.peak).toBeLessThanOrEqual(4)
    expect(snapshot.signatures['paper/figures/fig7.png']).toBe('1:old')
    // A file the host answered for reads as it is now.
    expect(snapshot.signatures['paper/figures/fig8.png']).toBe('2:22')
    // A missing manuscript is missing, not "unknown".
    expect(snapshot.manuscriptSignature).toBe('')
  })
})

describe('Results rows over many Runs', () => {
  const runs = Array.from({ length: 300 }, (_, index) => ({
    id: `run-${index}`,
    configPath: `runs/${index}/config.json`,
    hostId: 'runtime:server-a',
    workspaceId: 'w',
    workspacePath: '/p'
  }))

  it('reads configs a few at a time and only once per Run', async () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked reader reads only the id and config path.
    const first = await readConfigSeedKeys(runs as never)
    expect(first.size).toBe(300)
    expect(files.peak).toBeLessThanOrEqual(4)
    expect(files.textReads).toHaveLength(300)

    // An import that adds Runs reads only the new ones.
    const more = [...runs, { ...runs[0]!, id: 'run-new', configPath: 'runs/new/config.json' }]
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: as above.
    await readConfigSeedKeys(more as never)
    expect(files.textReads).toHaveLength(301)
  })

  it('stops reading when the view goes away and retries a read that failed', async () => {
    files.failText.add('runs/1/config.json')
    let live = true
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: as above.
    const pending = readConfigSeedKeys(runs as never, () => live)
    await new Promise((resolve) => setTimeout(resolve, 3))
    live = false
    await pending
    expect(files.textReads.length).toBeLessThan(40)

    files.textReads.length = 0
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: as above.
    await readConfigSeedKeys(runs.slice(0, 3) as never)
    expect(files.textReads).toContain('runs/1/config.json')
  })
})

describe('paced research polls', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reads a server no more often than its floor, and the local disk as asked', () => {
    expect(researchPollInterval('runtime:server-a', 3000)).toBe(10_000)
    expect(researchPollInterval('local', 3000)).toBe(3000)
  })

  it('runs one pass at a time and waits twice as long after a slow one', async () => {
    vi.useFakeTimers()
    let release = (): void => {}
    const pass = vi.fn(() => new Promise<void>((resolve) => (release = resolve)))
    const stop = startResearchPacedPoll(pass, 1000)

    await vi.advanceTimersByTimeAsync(1000)
    expect(pass).toHaveBeenCalledTimes(1)
    // Ticks and focus while the pass still runs start nothing.
    await vi.advanceTimersByTimeAsync(5000)
    window.dispatchEvent(new Event('focus'))
    expect(pass).toHaveBeenCalledTimes(1)

    release()
    await vi.advanceTimersByTimeAsync(0)
    // The pass took 5 s, so the next waits 10 s.
    await vi.advanceTimersByTimeAsync(9000)
    expect(pass).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2000)
    expect(pass).toHaveBeenCalledTimes(2)
    stop()
  })

  it('reads nothing while the window is hidden', async () => {
    vi.useFakeTimers()
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    const pass = vi.fn(async () => undefined)
    const stop = startResearchPacedPoll(pass, 1000, { immediately: true })
    await vi.advanceTimersByTimeAsync(5000)
    expect(pass).not.toHaveBeenCalled()
    hidden.mockRestore()
    window.dispatchEvent(new Event('focus'))
    expect(pass).toHaveBeenCalledTimes(1)
    stop()
  })
})
