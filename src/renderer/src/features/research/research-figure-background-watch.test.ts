import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = vi.hoisted(() => new Map<string, { text: string; mtime: number }>())
const hang = vi.hoisted(() => ({ next: false }))

vi.mock('./research-project-files', () => ({
  projectOwnerKey: (owner: { hostId: string; workspaceId: string }) =>
    JSON.stringify([owner.hostId, owner.workspaceId]),
  listProjectDirectory: async (_owner: unknown, folder: string) => {
    if (hang.next) {
      hang.next = false
      // A link the host never answers on.
      return new Promise(() => undefined)
    }
    const names = new Map<string, boolean>()
    for (const path of files.keys()) {
      if (path.startsWith(`${folder}/`)) {
        const rest = path.slice(folder.length + 1)
        names.set(rest.split('/')[0], rest.includes('/'))
      }
    }
    return names.size
      ? [...names].map(([name, isDirectory]) => ({ name, isDirectory, isSymlink: false }))
      : null
  },
  projectFileSignature: async (_owner: unknown, path: string) => {
    const file = files.get(path)
    if (!file) {
      throw new Error(`ENOENT ${path}`)
    }
    return { signature: `${file.text.length}:${file.mtime}`, mtime: file.mtime }
  },
  readProjectText: async (_owner: unknown, path: string) => {
    const file = files.get(path)
    if (!file) {
      throw new Error(`ENOENT ${path}`)
    }
    return file.text
  },
  writeProjectText: async (_owner: unknown, path: string, text: string) => {
    files.set(path, { text, mtime: 1 })
  },
  deleteProjectPath: async (_owner: unknown, path: string) => {
    files.delete(path)
  }
}))

import {
  createFigureBackgroundWatch,
  CRITIC_SCAN_GRACE_MS,
  LOOK_STUCK_MS,
  REQUEST_PROBE_MS,
  WATCH_COLD_MS,
  WATCH_HOT_MS
} from './research-figure-background-watch'
import type { FigureCriticRequest, FigureRenderRequest } from './research-figure-background-watch'

const owner = { hostId: 'ssh:alpha', workspaceId: 'w1', workspacePath: '/home/me/paper' }
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('the figure background watch', () => {
  let clock = 0
  let asked: FigureRenderRequest[] = []
  const watch = () => {
    const created = createFigureBackgroundWatch({
      now: () => clock,
      render: (request) => asked.push(request)
    })
    created.setProjects([owner])
    return created
  }

  beforeEach(() => {
    files.clear()
    clock = 1_000_000
    asked = []
    files.set('.aster/project.json', {
      text: '{"manuscript":{"source":"paper/main.tex"}}',
      mtime: 1
    })
    files.set('.aster/figures/method.excalidraw', { text: '{"elements":[]}', mtime: 1 })
    files.set('paper/figures/old.excalidraw', { text: '{"elements":[]}', mtime: 1 })
  })

  it('stamps the project and checks every figure once, beside the manuscript too', async () => {
    const watcher = watch()
    watcher.tick()
    await settle()
    const stamp = JSON.parse(files.get('.aster/cache/figures/.aster-renderer.json')?.text ?? '{}')
    expect(stamp.renderer).toBe('aster-desktop')
    expect(Date.parse(stamp.at)).toBe(clock)
    expect(
      asked.map((request) => [
        request.target.folder,
        request.target.slug,
        request.priority,
        request.delayMs
      ])
    ).toEqual([
      ['.aster/figures', 'method', 0, 0],
      ['paper/figures', 'old', 0, 0]
    ])
  })

  it('renders a changed scene after the debounce and looks again often for a while', async () => {
    const watcher = watch()
    watcher.tick()
    await settle()
    asked = []
    files.set('.aster/figures/method.excalidraw', { text: '{"elements":[1]}', mtime: 2 })
    clock += WATCH_COLD_MS
    watcher.tick()
    await settle()
    expect(asked).toEqual([
      { target: { owner, folder: '.aster/figures', slug: 'method' }, priority: 1 }
    ])
    asked = []
    clock += WATCH_HOT_MS
    files.set('.aster/cache/figures/method.request.json', { text: '{}', mtime: 3 })
    watcher.tick()
    await settle()
    expect(asked).toEqual([
      { target: { owner, folder: '.aster/figures', slug: 'method' }, priority: 2, delayMs: 0 }
    ])
    expect(files.has('.aster/cache/figures/method.request.json')).toBe(false)
  })

  it('leaves a project that is not a research project alone', async () => {
    files.delete('.aster/project.json')
    const watcher = watch()
    watcher.tick()
    await settle()
    expect(asked).toEqual([])
    expect(files.has('.aster/cache/figures/.aster-renderer.json')).toBe(false)
  })
})

describe('requests a harness leaves for Aster', () => {
  let clock = 0
  let asked: FigureRenderRequest[] = []
  let critics: FigureCriticRequest[] = []
  const watch = () => {
    const created = createFigureBackgroundWatch({
      now: () => clock,
      render: (request) => asked.push(request),
      critic: (request) => critics.push(request)
    })
    created.setProjects([owner])
    return created
  }
  const slugOf = (request: FigureRenderRequest | FigureCriticRequest): string =>
    'target' in request ? request.target.slug : request.slug

  beforeEach(() => {
    files.clear()
    clock = 1_000_000
    asked = []
    critics = []
    files.set('.aster/project.json', {
      text: '{"manuscript":{"source":"paper/main.tex"}}',
      mtime: 1
    })
    files.set('.aster/figures/method.excalidraw', { text: '{"elements":[]}', mtime: 1 })
  })

  it('passes on which `figures preview` call is waiting, so a failure can name it', async () => {
    const watcher = watch()
    watcher.tick()
    await settle()
    asked = []
    clock += WATCH_HOT_MS
    files.set('.aster/cache/figures/method.request.json', {
      text: '{"sceneSha256":"x","id":"a1b2c3d4"}',
      mtime: 3
    })
    clock += WATCH_COLD_MS
    watcher.tick()
    await settle()
    expect(asked).toEqual([
      {
        target: { owner, folder: '.aster/figures', slug: 'method' },
        priority: 2,
        delayMs: 0,
        requestId: 'a1b2c3d4'
      }
    ])
  })

  it('answers a request within seconds, between full looks, without queueing the scene again', async () => {
    const watcher = watch()
    watcher.tick()
    await settle()
    asked = []
    // The agent rewrote the scene and asked for a preview, 3 s into a long (cold) wait.
    clock += REQUEST_PROBE_MS + 1
    files.set('.aster/figures/method.excalidraw', { text: '{"elements":[1,2]}', mtime: 2 })
    files.set('.aster/cache/figures/method.request.json', { text: '{"id":"deadbeef"}', mtime: 3 })
    watcher.tick()
    await settle()
    expect(asked.map((request) => [slugOf(request), request.priority])).toEqual([['method', 2]])
    expect(files.has('.aster/cache/figures/method.request.json')).toBe(false)
    // The next full look sees nothing new in that scene: this render read it as it is.
    asked = []
    clock += WATCH_COLD_MS
    watcher.tick()
    await settle()
    expect(asked).toEqual([])
  })

  it('keeps a request for a figure it has not found yet, and answers it once it has', async () => {
    const watcher = watch()
    files.set('.aster/cache/figures/fresh.request.json', { text: '{"id":"cafebabe"}', mtime: 3 })
    watcher.tick()
    await settle()
    expect(asked.map(slugOf)).toEqual(['method'])
    files.set('.aster/figures/fresh.excalidraw', { text: '{"elements":[]}', mtime: 4 })
    clock += WATCH_COLD_MS
    watcher.tick()
    await settle()
    expect(asked.filter((request) => request.priority === 2).map(slugOf)).toEqual(['fresh'])
    expect(files.has('.aster/cache/figures/fresh.request.json')).toBe(false)
  })

  it('hands an art director ask to the starter, whichever page is open', async () => {
    const watcher = watch()
    watcher.tick()
    await settle()
    clock += REQUEST_PROBE_MS + 1
    files.set('.aster/cache/figures/method.critic-request.json', {
      text: JSON.stringify({
        slug: 'method',
        scene: '.aster/figures/method.excalidraw',
        wantCritic: '2026-12-14T06:00:00.000Z'
      }),
      mtime: 3
    })
    watcher.tick()
    await settle()
    expect(critics).toEqual([{ owner, folder: '.aster/figures', slug: 'method' }])
    expect(files.has('.aster/cache/figures/method.critic-request.json')).toBe(false)
  })

  it('does not open an art director for a folder the project does not list', async () => {
    const watcher = watch()
    watcher.tick()
    await settle()
    clock += REQUEST_PROBE_MS + 1
    files.set('.aster/cache/figures/method.critic-request.json', {
      text: JSON.stringify({ slug: 'method', scene: '../elsewhere/method.excalidraw' }),
      mtime: 3
    })
    files.set('.aster/cache/figures/odd.critic-request.json', { text: 'not json', mtime: 3 })
    watcher.tick()
    await settle()
    expect(critics).toEqual([])
    expect(files.has('.aster/cache/figures/method.critic-request.json')).toBe(false)
    expect(files.has('.aster/cache/figures/odd.critic-request.json')).toBe(false)
  })

  it('finds an art director asked for while Aster was away, once, after a grace', async () => {
    files.set('.aster/figures/.careful/method.json', {
      text: JSON.stringify({ wantCritic: new Date().toISOString() }),
      mtime: 3
    })
    const watcher = watch()
    watcher.tick()
    await settle()
    // Why a grace: a window this one took over from may still be starting that very chat.
    expect(critics).toEqual([])
    clock += CRITIC_SCAN_GRACE_MS
    watcher.tick()
    await settle()
    expect(critics).toEqual([{ owner, folder: '.aster/figures', slug: 'method' }])
    clock += WATCH_COLD_MS
    watcher.tick()
    await settle()
    expect(critics).toHaveLength(1)
  })

  it('takes nothing once stopped: a request stays in the project for the window that leads', async () => {
    const watcher = watch()
    watcher.tick()
    await settle()
    asked = []
    watcher.stop()
    clock += REQUEST_PROBE_MS + 1
    files.set('.aster/cache/figures/method.request.json', { text: '{"id":"deadbeef"}', mtime: 3 })
    watcher.tick()
    await settle()
    expect(asked).toEqual([])
    expect(files.has('.aster/cache/figures/method.request.json')).toBe(true)
  })
})

describe('a host that stops answering', () => {
  it('does not keep the project from being looked at again, nor from being stamped', async () => {
    files.clear()
    let clock = 5_000_000
    const asked: FigureRenderRequest[] = []
    files.set('.aster/project.json', { text: '{}', mtime: 1 })
    files.set('.aster/figures/method.excalidraw', { text: '{"elements":[]}', mtime: 1 })
    const watcher = createFigureBackgroundWatch({
      now: () => clock,
      render: (request) => asked.push(request)
    })
    watcher.setProjects([owner])
    hang.next = true
    watcher.tick()
    await settle()
    expect(asked).toEqual([])
    // Still waiting on the host a minute later: nothing new starts behind it.
    clock += LOOK_STUCK_MS - 1000
    watcher.tick()
    await settle()
    expect(asked).toEqual([])
    // Past the limit the look is let go; after its back-off the project is looked at again.
    clock += 2000
    watcher.tick()
    await settle()
    clock += WATCH_COLD_MS * 8
    watcher.tick()
    await settle()
    expect(asked.map((request) => request.target.slug)).toEqual(['method'])
    expect(files.has('.aster/cache/figures/.aster-renderer.json')).toBe(true)
  })
})
