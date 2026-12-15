import { vi } from 'vitest'
import type { PreloadApi } from '../../../preload/api-types'
import type { StoredWebRuntimeEnvironment } from './web-runtime-environment'

export const TEST_COMMIT_OID = '0123456789abcdef0123456789abcdef01234567'

export class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>()

  get length(): number {
    return this.values.size
  }

  clear(): void {
    this.values.clear()
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  key(index: number): string | null {
    return Array.from(this.values.keys())[index] ?? null
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
}

export function installBrowserGlobals(userAgent = 'Linux'): {
  window: Window & typeof globalThis
  storage: MemoryStorage
} {
  const storage = new MemoryStorage()
  const windowStub = {
    localStorage: storage,
    location: {
      protocol: 'http:',
      reload: vi.fn()
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    atob: (value: string) => Buffer.from(value, 'base64').toString('binary'),
    btoa: (value: string) => Buffer.from(value, 'binary').toString('base64')
  } as unknown as Window & typeof globalThis
  vi.stubGlobal('window', windowStub)
  vi.stubGlobal('navigator', { userAgent, hardwareConcurrency: 8 })
  return { window: windowStub, storage }
}

export async function installApi(userAgent?: string): Promise<{
  api: PreloadApi
  storage: MemoryStorage
  window: Window & typeof globalThis
}> {
  const globals = installBrowserGlobals(userAgent)
  const { installWebPreloadApi } = await import('./web-preload-api')
  installWebPreloadApi()
  return {
    api: globals.window.api,
    storage: globals.storage,
    window: globals.window
  }
}

export function writeStoredRuntimeEnvironment(storage: Storage, environmentId = 'web-env-1'): void {
  storage.setItem(
    'orca.web.runtimeEnvironment.v1',
    JSON.stringify({
      id: environmentId,
      name: 'Test runtime',
      createdAt: 1,
      updatedAt: 1,
      lastUsedAt: null,
      runtimeId: null,
      preferredEndpointId: `ws-${environmentId}`,
      endpoints: [
        {
          id: `ws-${environmentId}`,
          kind: 'websocket',
          label: 'WebSocket',
          endpoint: 'ws://127.0.0.1:1234',
          deviceToken: 'token',
          publicKeyB64: 'public-key'
        }
      ]
    })
  )
}

export function encodePairingCode(overrides: Record<string, unknown> = {}): string {
  return Buffer.from(
    JSON.stringify({
      v: 2,
      endpoint: 'wss://server.example:443',
      deviceToken: 'server-token',
      publicKeyB64: 'server-key',
      ...overrides
    }),
    'utf8'
  ).toString('base64url')
}

/** A paired server record for the tests; `key` makes its host key (and so its identity) differ. */
export function storedEnvironmentRecord(
  environmentId: string,
  overrides: Partial<StoredWebRuntimeEnvironment> = {}
): StoredWebRuntimeEnvironment {
  return {
    id: environmentId,
    name: `Server ${environmentId}`,
    createdAt: 1,
    updatedAt: 1,
    lastUsedAt: null,
    runtimeId: null,
    preferredEndpointId: `ws-${environmentId}`,
    endpoints: [
      {
        id: `ws-${environmentId}`,
        kind: 'websocket',
        label: 'WebSocket',
        endpoint: `ws://${environmentId}.example:1234`,
        deviceToken: `token-${environmentId}`,
        publicKeyB64: `key-${environmentId}`
      }
    ],
    ...overrides
  }
}

/** The active server at the v1 slot and the others beside it, as a phone with two servers has. */
export function writePairedServers(
  storage: Storage,
  active: string,
  others: readonly string[] = []
): void {
  storage.setItem('orca.web.runtimeEnvironment.v1', JSON.stringify(storedEnvironmentRecord(active)))
  if (others.length > 0) {
    storage.setItem(
      'orca.web.runtimeEnvironment.peers.v1',
      JSON.stringify({ v: 1, environments: others.map((id) => storedEnvironmentRecord(id)) })
    )
  }
}
