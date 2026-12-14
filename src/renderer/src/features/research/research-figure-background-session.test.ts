import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = vi.hoisted(() => new Map<string, { text: string; mtime: number }>())

vi.mock('./research-project-files', () => ({
  projectOwnerKey: (owner: { hostId: string; workspaceId: string }) =>
    JSON.stringify([owner.hostId, owner.workspaceId]),
  listProjectDirectory: async (_owner: unknown, folder: string) => {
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
  bindFigureRendererToLeader,
  createFigureBackgroundSession,
  type FigureTickApi
} from './research-figure-background-session'
import type { FigureCriticRequest } from './research-figure-background-watch'
import type { FigureTarget } from './research-figures-export'

const owner = { hostId: 'ssh:alpha', workspaceId: 'w1', workspacePath: '/home/me/paper' }
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

function setup() {
  const rendered: string[] = []
  const critics: FigureCriticRequest[] = []
  const aborted: AbortSignal[] = []
  const session = createFigureBackgroundSession({
    owners: () => [owner],
    runner: {
      render: (target: FigureTarget, options) => {
        rendered.push(target.slug)
        aborted.push(options.signal)
        // Never ends: a render that is still running when the window stops leading.
        return new Promise(() => undefined)
      },
      report: async () => undefined
    },
    startCritic: (request) => critics.push(request)
  })
  return { session, rendered, critics, aborted }
}

beforeEach(() => {
  files.clear()
  files.set('.aster/project.json', { text: '{}', mtime: 1 })
  files.set('.aster/figures/method.excalidraw', { text: '{"elements":[]}', mtime: 1 })
})

describe('a window’s turn as the app’s figure renderer', () => {
  it('looks after the projects and renders what lags, tick by tick', async () => {
    const { session, rendered } = setup()
    session.tick()
    await settle()
    session.tick()
    await settle()
    expect(rendered).toEqual(['method'])
    expect(files.has('.aster/cache/figures/.aster-renderer.json')).toBe(true)
  })

  it('leaves a request for the next leader once it has stopped, and abandons its renders', async () => {
    const { session, rendered, aborted } = setup()
    session.tick()
    await settle()
    session.tick()
    await settle()
    expect(rendered).toEqual(['method'])
    session.stop()
    expect(aborted[0].aborted).toBe(true)
    expect(session.isStopped()).toBe(true)
    // An agent asks for a preview after the handover: the old leader must not take the request.
    files.set('.aster/cache/figures/method.request.json', { text: '{"id":"a1b2c3d4"}', mtime: 2 })
    session.tick()
    await settle()
    expect(files.has('.aster/cache/figures/method.request.json')).toBe(true)
    expect(rendered).toEqual(['method'])
  })

  it('does not take an art director ask, nor start a chat, once stopped', async () => {
    const { session, critics } = setup()
    session.tick()
    await settle()
    session.stop()
    files.set('.aster/cache/figures/method.critic-request.json', {
      text: JSON.stringify({ slug: 'method', scene: '.aster/figures/method.excalidraw' }),
      mtime: 2
    })
    session.tick()
    await settle()
    expect(files.has('.aster/cache/figures/method.critic-request.json')).toBe(true)
    expect(critics).toEqual([])
  })
})

type Offer = { listener: () => void; options: Parameters<FigureTickApi['onBackgroundTick']>[1] }

function fakeApi() {
  const offers: Offer[] = []
  const removed: Offer[] = []
  const api: FigureTickApi = {
    onBackgroundTick: (listener, options) => {
      const offer = { listener, options }
      offers.push(offer)
      return () => removed.push(offer)
    }
  }
  return { api, offers, removed }
}

describe('offering this window as the figure renderer', () => {
  it('renders only while the main process says this window leads, and stops when another does', () => {
    const { api, offers } = fakeApi()
    const sessions: { ticks: number; stopped: boolean }[] = []
    bindFigureRendererToLeader(api, 'window', () => {
      const state = { ticks: 0, stopped: false }
      sessions.push(state)
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a stand-in session with the two calls the binding makes.
      return {
        tick: () => {
          state.ticks += 1
        },
        stop: () => {
          state.stopped = true
        },
        isStopped: () => state.stopped
      } as unknown as ReturnType<typeof createFigureBackgroundSession>
    })
    const [offer] = offers
    expect(offer.options.kind).toBe('window')
    // Not the leader yet: a stray tick starts nothing.
    offer.listener()
    expect(sessions).toEqual([])
    offer.options.onLeader(true)
    offer.listener()
    offer.listener()
    expect(sessions).toEqual([{ ticks: 2, stopped: false }])
    // Told again (the page reloaded under the same leader): still one session.
    offer.options.onLeader(true)
    expect(sessions).toHaveLength(1)
    // Another window takes over: this one stops, and a late tick does nothing.
    offer.options.onLeader(false)
    offer.listener()
    expect(sessions).toEqual([{ ticks: 2, stopped: true }])
    // It leads again later: a fresh session, not the old one.
    offer.options.onLeader(true)
    offer.listener()
    expect(sessions).toEqual([
      { ticks: 2, stopped: true },
      { ticks: 1, stopped: false }
    ])
  })

  it('stops its session and withdraws the offer when the window goes', () => {
    const { api, offers, removed } = fakeApi()
    const state = { stopped: false }
    const unbind = bindFigureRendererToLeader(api, 'app', () => {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a stand-in session with the two calls the binding makes.
      return {
        tick: () => undefined,
        stop: () => {
          state.stopped = true
        },
        isStopped: () => state.stopped
      } as unknown as ReturnType<typeof createFigureBackgroundSession>
    })
    offers[0].options.onLeader(true)
    unbind()
    expect(state.stopped).toBe(true)
    expect(removed).toEqual([offers[0]])
  })
})
