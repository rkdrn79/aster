import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'

// The worker is plain script served beside web-index.html; run it as the browser would, against
// a stand-in for the service-worker global.

const SOURCE = readFileSync(resolve('src/renderer/web-public/sw.js'), 'utf8')
const SCRIPT_URL = 'https://rkdrn79.github.io/aster-site/app/sw.js'
const APP_URL = 'https://rkdrn79.github.io/aster-site/app/web-index.html'

type Handler = (event: Record<string, unknown>) => void

function loadWorker(options: { scope?: string; windows?: { url: string }[] } = {}) {
  const handlers = new Map<string, Handler>()
  const shown: { title: string; options: Record<string, unknown> }[] = []
  const opened: string[] = []
  const messages: unknown[] = []
  let focused = 0
  const windows = (options.windows ?? []).map((window) => ({
    url: window.url,
    focus: () => {
      focused += 1
      return Promise.resolve()
    },
    postMessage: (message: unknown) => messages.push(message)
  }))
  const scope = options.scope ?? 'https://rkdrn79.github.io/aster-site/app/'
  const self = {
    location: { href: SCRIPT_URL },
    registration: {
      scope,
      showNotification: (title: string, notification: Record<string, unknown>) => {
        shown.push({ title, options: notification })
        return Promise.resolve()
      }
    },
    clients: {
      claim: () => Promise.resolve(),
      matchAll: () => Promise.resolve(windows),
      openWindow: (url: string) => {
        opened.push(url)
        return Promise.resolve()
      }
    },
    skipWaiting: () => undefined,
    addEventListener: (type: string, handler: Handler) => handlers.set(type, handler)
  }
  vm.runInNewContext(SOURCE, { self, URL })
  const waits: Promise<unknown>[] = []
  const dispatch = async (type: string, event: Record<string, unknown>): Promise<void> => {
    handlers.get(type)?.({
      ...event,
      waitUntil: (promise: Promise<unknown>) => waits.push(promise)
    })
    await Promise.all(waits.splice(0))
  }
  return { dispatch, shown, opened, messages, focused: () => focused, scope }
}

const pushOf = (payload: unknown) => ({ data: { json: () => payload } })
const clickOf = (data: unknown) => ({ notification: { close: () => undefined, data } })

describe('showing a push', () => {
  it('shows one notification with the payload id as its tag and the target kept', async () => {
    const worker = loadWorker({ scope: 'https://rkdrn79.github.io/aster-site/app/push/web-a/' })
    const target = { kind: 'inbox', worktreeId: 'w', item: 'proposal:w:3' }
    await worker.dispatch(
      'push',
      pushOf({
        v: 1,
        id: 'research:w:abc',
        title: 'Needs your decision · lora',
        body: '1 proposal.',
        target
      })
    )
    expect(worker.shown).toHaveLength(1)
    expect(worker.shown[0].title).toBe('Needs your decision · lora')
    expect(worker.shown[0].options).toMatchObject({
      body: '1 proposal.',
      tag: 'research:w:abc',
      data: { target, scope: 'https://rkdrn79.github.io/aster-site/app/push/web-a/' }
    })
  })

  it('still shows a notification for a push that is not JSON, or has no target', async () => {
    const worker = loadWorker()
    await worker.dispatch('push', {
      data: {
        json: () => {
          throw new Error('not json')
        }
      }
    })
    await worker.dispatch('push', { data: null })
    await worker.dispatch('push', pushOf('a string'))
    await worker.dispatch('push', pushOf({ title: 'A Run ended' }))
    expect(worker.shown.map((entry) => entry.title)).toEqual([
      'Aster',
      'Aster',
      'Aster',
      'A Run ended'
    ])
    expect(worker.shown[3].options).toMatchObject({ data: { target: null } })
    expect(worker.shown[3].options).not.toHaveProperty('tag')
  })

  it('keeps a target of a kind it has never seen for the page to read', async () => {
    const worker = loadWorker()
    const target = { kind: 'something-new', worktreeId: 'w' }
    await worker.dispatch('push', pushOf({ id: 'x', title: 't', body: 'b', target }))
    expect(worker.shown[0].options).toMatchObject({ data: { target } })
  })
})

describe('opening the app from a tap', () => {
  const inbox = { kind: 'inbox', worktreeId: 'w', item: 'proposal:w:3' }
  const scope = 'https://rkdrn79.github.io/aster-site/app/push/web-a/'

  it('focuses the open window and tells it the target and the scope', async () => {
    const worker = loadWorker({ windows: [{ url: APP_URL }] })
    await worker.dispatch('notificationclick', clickOf({ target: inbox, scope }))
    expect(worker.focused()).toBe(1)
    expect(worker.messages).toEqual([{ type: 'aster-notify-open', target: inbox, scope }])
    expect(worker.opened).toEqual([])
  })

  it('finds the app window even though the registration scope is a subfolder of its own', async () => {
    const worker = loadWorker({ scope, windows: [{ url: `${APP_URL}#x` }] })
    await worker.dispatch('notificationclick', clickOf({ target: inbox, scope }))
    expect(worker.opened).toEqual([])
    expect(worker.messages).toHaveLength(1)
  })

  it('opens web-index.html with the target and the scope on a cold start', async () => {
    const worker = loadWorker()
    await worker.dispatch('notificationclick', clickOf({ target: inbox, scope }))
    expect(worker.opened).toHaveLength(1)
    const url = new URL(worker.opened[0])
    expect(url.origin + url.pathname).toBe(
      'https://rkdrn79.github.io/aster-site/app/web-index.html'
    )
    expect(JSON.parse(url.searchParams.get('notify') ?? 'null')).toEqual(inbox)
    expect(url.searchParams.get('pushScope')).toBe(scope)
  })

  it('does not take a window of another site or folder for the app', async () => {
    const worker = loadWorker({ windows: [{ url: 'https://rkdrn79.github.io/other/page.html' }] })
    await worker.dispatch('notificationclick', clickOf({ target: inbox, scope }))
    expect(worker.opened).toHaveLength(1)
  })

  it('opens the app as before for a notification with no target', async () => {
    const open = loadWorker({ windows: [{ url: APP_URL }] })
    await open.dispatch('notificationclick', clickOf({ target: null }))
    expect(open.focused()).toBe(1)
    expect(open.messages).toEqual([])
    const cold = loadWorker()
    await cold.dispatch('notificationclick', clickOf(undefined))
    expect(cold.opened).toEqual(['https://rkdrn79.github.io/aster-site/app/web-index.html'])
  })

  it('falls back to its own scope for a notification shown by an older worker', async () => {
    const worker = loadWorker({ scope })
    await worker.dispatch('notificationclick', clickOf({ target: inbox }))
    expect(new URL(worker.opened[0]).searchParams.get('pushScope')).toBe(scope)
  })
})
