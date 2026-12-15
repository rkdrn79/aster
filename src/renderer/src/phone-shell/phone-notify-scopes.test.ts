import { describe, expect, it } from 'vitest'
import {
  absolutePushScope,
  forgetPushScope,
  hostIdForPushScope,
  LEGACY_PUSH_SCOPE,
  ownPushScope,
  PUSH_SCOPES_STORAGE_KEY,
  readPushScopeMap,
  resolvePushScope,
  type PushScopeRegistration
} from './phone-notify-scopes'

const BASE = 'https://rkdrn79.github.io/aster-site/app/web-index.html'
const LEGACY_HREF = 'https://rkdrn79.github.io/aster-site/app/'

class MemoryStorage {
  private readonly values = new Map<string, string>()
  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
}

// base64url of bytes [1, 2, 3, 4]
const KEY_A = 'AQIDBA'
const KEY_B = 'BQYHCA'
const keyBytes = (key: string): ArrayBuffer =>
  Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/').padEnd(8, '=')), (c) =>
    c.charCodeAt(0)
  ).buffer

const legacyRegistration = (key: string | null): PushScopeRegistration => ({
  scope: LEGACY_HREF,
  pushManager: {
    getSubscription: () =>
      Promise.resolve(key ? { options: { applicationServerKey: keyBytes(key) } } : null)
  }
})

describe('a scope for each server', () => {
  it('derives a scope from the server id, inside the folder the worker lives in', () => {
    expect(ownPushScope('web-1234')).toBe('./push/web-1234/')
    expect(absolutePushScope(ownPushScope('web-1234'), BASE)).toBe(
      'https://rkdrn79.github.io/aster-site/app/push/web-1234/'
    )
    expect(ownPushScope('odd id/∂')).toBe('./push/odd%20id%2F%E2%88%82/')
  })

  it('gives a server with no older subscription its own scope and remembers it', async () => {
    const storage = new MemoryStorage()
    const scope = await resolvePushScope({
      hostId: 'vega',
      publicKey: KEY_A,
      registrations: [],
      base: BASE,
      storage
    })
    expect(scope).toBe('./push/vega/')
    expect(readPushScopeMap(storage)).toEqual({ vega: './push/vega/' })
  })

  it('keeps a server on the scope it already has, whatever is registered', async () => {
    const storage = new MemoryStorage()
    storage.setItem(PUSH_SCOPES_STORAGE_KEY, JSON.stringify({ vega: LEGACY_PUSH_SCOPE }))
    expect(
      await resolvePushScope({
        hostId: 'vega',
        publicKey: KEY_B,
        registrations: [legacyRegistration(KEY_A)],
        base: BASE,
        storage
      })
    ).toBe(LEGACY_PUSH_SCOPE)
  })
})

describe('the subscription an older phone left at the app folder', () => {
  it('stays with the server whose key signed it', async () => {
    const storage = new MemoryStorage()
    const scope = await resolvePushScope({
      hostId: 'vega',
      publicKey: KEY_A,
      registrations: [legacyRegistration(KEY_A)],
      base: BASE,
      storage
    })
    expect(scope).toBe(LEGACY_PUSH_SCOPE)
    expect(readPushScopeMap(storage)).toEqual({ vega: './' })
  })

  it('is left alone by a server with another key, which takes a scope of its own', async () => {
    const storage = new MemoryStorage()
    const scope = await resolvePushScope({
      hostId: 'beta',
      publicKey: KEY_B,
      registrations: [legacyRegistration(KEY_A)],
      base: BASE,
      storage
    })
    expect(scope).toBe('./push/beta/')
  })

  it('goes to one server only: a second server with the same key does not take it', async () => {
    const storage = new MemoryStorage()
    const input = {
      publicKey: KEY_A,
      registrations: [legacyRegistration(KEY_A)],
      base: BASE,
      storage
    }
    expect(await resolvePushScope({ ...input, hostId: 'vega' })).toBe('./')
    expect(await resolvePushScope({ ...input, hostId: 'clone' })).toBe('./push/clone/')
  })

  it('is not claimed when there is no subscription at the folder', async () => {
    const storage = new MemoryStorage()
    expect(
      await resolvePushScope({
        hostId: 'vega',
        publicKey: KEY_A,
        registrations: [legacyRegistration(null)],
        base: BASE,
        storage
      })
    ).toBe('./push/vega/')
  })

  it('never unsubscribes anything while choosing', async () => {
    let unsubscribed = false
    // Why a variable: the registration type has no unsubscribe, which is the point of the test.
    const subscription = {
      options: { applicationServerKey: keyBytes(KEY_A) },
      unsubscribe: () => {
        unsubscribed = true
      }
    }
    const registration: PushScopeRegistration = {
      scope: LEGACY_HREF,
      pushManager: { getSubscription: () => Promise.resolve(subscription) }
    }
    await resolvePushScope({
      hostId: 'beta',
      publicKey: KEY_B,
      registrations: [registration],
      base: BASE,
      storage: new MemoryStorage()
    })
    expect(unsubscribed).toBe(false)
  })
})

describe('which server a tapped notification came from', () => {
  const map = { vega: './', beta: './push/beta/' }

  it('maps the scope back to the server through the record', () => {
    expect(hostIdForPushScope(LEGACY_HREF, map, BASE)).toBe('vega')
    expect(hostIdForPushScope(`${LEGACY_HREF}push/beta/`, map, BASE)).toBe('beta')
  })

  it('reads an own scope back to its server even with no record', () => {
    expect(hostIdForPushScope(`${LEGACY_HREF}push/web-9/`, {}, BASE)).toBe('web-9')
    expect(hostIdForPushScope(`${LEGACY_HREF}push/odd%20id/`, {}, BASE)).toBe('odd id')
  })

  it('names no server for the folder scope nobody claimed, or for no scope', () => {
    expect(hostIdForPushScope(LEGACY_HREF, {}, BASE)).toBeNull()
    expect(hostIdForPushScope(null, map, BASE)).toBeNull()
    expect(hostIdForPushScope('not a url', {}, BASE)).toBeNull()
  })
})

describe('the scope record', () => {
  it('survives a damaged value', () => {
    const storage = new MemoryStorage()
    storage.setItem(PUSH_SCOPES_STORAGE_KEY, '{nope')
    expect(readPushScopeMap(storage)).toEqual({})
    storage.setItem(PUSH_SCOPES_STORAGE_KEY, JSON.stringify({ a: './x/', b: 3, c: '' }))
    expect(readPushScopeMap(storage)).toEqual({ a: './x/' })
  })

  it('forgets one server and keeps the others', () => {
    const storage = new MemoryStorage()
    storage.setItem(PUSH_SCOPES_STORAGE_KEY, JSON.stringify({ a: './', b: './push/b/' }))
    forgetPushScope('a', storage)
    expect(readPushScopeMap(storage)).toEqual({ b: './push/b/' })
  })
})
