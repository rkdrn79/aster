import { describe, expect, it } from 'vitest'
import { researchMirrorRequestSchema } from '../../../../shared/research/research-mirror'
import { createFixtureHosts, FixtureRpcError } from './phone-inbox-fixtures'
import {
  phoneMirrorCall,
  registerPhoneMirror,
  resolvePhoneMirrorTarget
} from './phone-inbox-mirror-register'

const request = researchMirrorRequestSchema.parse({
  schema: 'aster_mirror_request/v1',
  digest: 'a'.repeat(16),
  server: 'Beta',
  home: 'VEGA',
  project: { name: 'lora', homePath: '/work/lora' },
  base: '/data/me/aster',
  datasets: {},
  env: {},
  need: 'no-desktop'
})

const MIRROR = {
  id: 'mir_abcdefghijkl',
  createdAt: '2026-12-15T12:00:00.000+00:00',
  project: { name: 'lora', homePath: '/work/lora' },
  home: { label: 'VEGA' },
  target: { label: 'Beta' },
  base: '/data/me/aster',
  datasets: {},
  env: {},
  maxGpus: null,
  maxHours: null
}
const CONNECTION = {
  endpoint: 'wss://relay.example/ws',
  hostPublicKeyB64: 'key',
  deviceToken: 'mirror-token'
}

describe('which paired server the agent means', () => {
  const paired = [
    { id: 'vega', name: 'VEGA' },
    { id: 'beta', name: 'Beta' },
    { id: 'gamma', name: 'GAMMA' }
  ]

  it('finds it by the name the person gave the server', () => {
    expect(resolvePhoneMirrorTarget({ hostId: 'vega' }, request, paired)).toEqual({
      status: 'ready',
      target: paired[1]
    })
  })

  it('never offers the home server as its own target', () => {
    const result = resolvePhoneMirrorTarget({ hostId: 'beta' }, request, paired)
    expect(result.status).toBe('choose')
    expect(result.status === 'choose' && result.candidates.map((c) => c.id)).toEqual([
      'vega',
      'gamma'
    ])
  })

  it("asks which server it is when no paired name matches, and takes the person's answer", () => {
    const odd = { ...request, server: 'the big cluster' }
    expect(resolvePhoneMirrorTarget({ hostId: 'vega' }, odd, paired).status).toBe('choose')
    expect(resolvePhoneMirrorTarget({ hostId: 'vega' }, odd, paired, 'gamma')).toEqual({
      status: 'ready',
      target: paired[2]
    })
  })

  it('says to pair the server first when the phone has only the home one', () => {
    expect(resolvePhoneMirrorTarget({ hostId: 'vega' }, request, [paired[0]])).toEqual({
      status: 'pair-first'
    })
  })
})

describe('registering from the phone', () => {
  const form = { base: '/data/me/aster', maxGpus: '', maxHours: '' }
  const entry = { hostId: 'vega', hostName: 'VEGA' }
  const target = { id: 'beta', name: 'Beta' }

  it("admits on the target, then adopts the target's answer on the home server", async () => {
    const api = createFixtureHosts({
      vega: { name: 'VEGA', handler: () => ({ mirror: { ...MIRROR, role: 'home' } }) },
      beta: {
        name: 'Beta',
        handler: () => ({ mirror: { ...MIRROR, role: 'target' }, connection: CONNECTION })
      }
    })
    const listing = await registerPhoneMirror({ api, entry, request, target, form })
    expect(listing.role).toBe('home')
    expect(api.calls.map((call) => `${call.hostId}:${call.method}`)).toEqual([
      'beta:researchMirror.admit',
      'vega:researchMirror.adopt'
    ])
    expect(api.calls[1].params).toMatchObject({ connection: CONNECTION })
    expect(api.calls[1].params).not.toHaveProperty('mirror.role')
  })

  it("takes the target's half back when the home server refuses", async () => {
    const api = createFixtureHosts({
      vega: {
        name: 'VEGA',
        handler: () => {
          throw new FixtureRpcError('relay_off', 'The relay is off on VEGA.')
        }
      },
      beta: {
        name: 'Beta',
        handler: (method) =>
          method === 'researchMirror.admit'
            ? { mirror: { ...MIRROR, role: 'target' }, connection: CONNECTION }
            : { revoked: true }
      }
    })
    await expect(registerPhoneMirror({ api, entry, request, target, form })).rejects.toThrow(
      'The relay is off on VEGA.'
    )
    expect(api.calls.map((call) => `${call.hostId}:${call.method}`)).toEqual([
      'beta:researchMirror.admit',
      'vega:researchMirror.adopt',
      'beta:researchMirror.revoke'
    ])
  })

  it('reaches a server only by its pairing, with the longer wait registration needs', async () => {
    const seen: unknown[] = []
    const api = createFixtureHosts({
      beta: {
        name: 'Beta',
        handler: () => {
          seen.push('answered')
          return {}
        }
      }
    })
    // Why wrapped: the fixture records calls but not their options, which are the point here.
    const call = api.call
    api.call = (hostId, method, params, options) => {
      seen.push([hostId, options])
      return call(hostId, method, params, options)
    }
    await phoneMirrorCall(api)({ kind: 'environment', environmentId: 'beta' }, 'x', {})
    expect(seen).toEqual([['beta', { timeoutMs: 60_000 }], 'answered'])
    await expect(phoneMirrorCall(api)({ kind: 'local' }, 'x', {})).rejects.toThrow()
  })
})
