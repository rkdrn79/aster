import { describe, expect, it, vi } from 'vitest'
import type { ResearchMirrorListing } from '../../../../shared/research/research-mirror'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import { RuntimeRpcCallError } from '@/runtime/runtime-rpc-result'
import {
  groupResearchMirrors,
  loadResearchMirrors,
  researchMirrorCapsText,
  revokeResearchMirror,
  type ResearchMirrorSource
} from './research-mirror-listing'
import type { ResearchMirrorCall } from './research-mirror-registration'

const LOCAL: ResearchMirrorSource = {
  key: 'local',
  name: 'This computer',
  target: { kind: 'local' }
}
const ALPHA: ResearchMirrorSource = {
  key: 'env-alpha',
  name: 'ALPHA',
  target: { kind: 'environment', environmentId: 'env-alpha' }
}
const BETA: ResearchMirrorSource = {
  key: 'env-beta',
  name: 'Beta',
  target: { kind: 'environment', environmentId: 'env-beta' }
}

function listing(
  id: string,
  role: 'home' | 'target',
  overrides: Partial<ResearchMirrorListing> = {}
): ResearchMirrorListing {
  return {
    id,
    role,
    createdAt: '2026-12-14T09:00:00.000Z',
    project: { name: 'lora', homePath: '/home/me/lora' },
    home: { label: 'ALPHA' },
    target: { label: 'Beta' },
    base: '/data/me/aster',
    datasets: {},
    env: {},
    maxGpus: null,
    maxHours: null,
    ...overrides
  }
}

function fakeCall(answer: (target: RuntimeClientTarget, method: string) => unknown) {
  const calls: { target: RuntimeClientTarget; method: string; params: unknown }[] = []
  // Why an untyped mock: it stands in for every result type the generic call can return.
  const call: ResearchMirrorCall = vi
    .fn()
    .mockImplementation(async (target: RuntimeClientTarget, method: string, params: unknown) => {
      calls.push({ target, method, params })
      return answer(target, method)
    })
  return { call, calls }
}

const sameTarget = (a: RuntimeClientTarget, b: RuntimeClientTarget): boolean =>
  JSON.stringify(a) === JSON.stringify(b)

describe('grouping mirrors', () => {
  it('shows a mirror both ends list once, with both ends to revoke on, newest first', () => {
    const rows = groupResearchMirrors([
      { source: ALPHA, mirrors: [listing('mir_AAAAAAAAAAAA', 'home')] },
      {
        source: BETA,
        mirrors: [
          listing('mir_AAAAAAAAAAAA', 'target'),
          listing('mir_BBBBBBBBBBBB', 'target', { createdAt: '2026-12-15T09:00:00.000Z' })
        ]
      },
      // The same runtime read twice adds no second holder.
      { source: ALPHA, mirrors: [listing('mir_AAAAAAAAAAAA', 'home')] }
    ])
    expect(rows.map((row) => [row.mirror.id, row.holders.map((holder) => holder.key)])).toEqual([
      ['mir_BBBBBBBBBBBB', ['env-beta']],
      ['mir_AAAAAAAAAAAA', ['env-alpha', 'env-beta']]
    ])
    expect(rows[1]?.mirror).not.toHaveProperty('role')
  })
})

describe('loading mirrors', () => {
  it('reads every runtime, names those it cannot reach, and treats an older server as none', async () => {
    const { call, calls } = fakeCall((target) => {
      if (sameTarget(target, ALPHA.target)) {
        return { mirrors: [listing('mir_AAAAAAAAAAAA', 'home')], relayHost: 'relay.example' }
      }
      if (sameTarget(target, BETA.target)) {
        throw new Error('timed out')
      }
      throw new RuntimeRpcCallError({
        id: '1',
        ok: false,
        error: { code: 'method_not_found', message: 'Unknown method: researchMirror.list' },
        _meta: { runtimeId: 'local' }
      })
    })
    const overview = await loadResearchMirrors([LOCAL, ALPHA, BETA], call)
    expect(calls.map((entry) => entry.method)).toEqual([
      'researchMirror.list',
      'researchMirror.list',
      'researchMirror.list'
    ])
    expect(overview.rows.map((row) => row.mirror.id)).toEqual(['mir_AAAAAAAAAAAA'])
    expect(overview.unreachable).toEqual(['Beta'])
  })
})

describe('revoking a mirror', () => {
  const row = {
    mirror: groupResearchMirrors([
      { source: ALPHA, mirrors: [listing('mir_AAAAAAAAAAAA', 'home')] }
    ])[0]!.mirror,
    holders: [ALPHA, BETA]
  }

  it('revokes it on every runtime that lists it', async () => {
    const { call, calls } = fakeCall(() => ({ revoked: true }))
    await expect(revokeResearchMirror(row, call)).resolves.toEqual({ left: [] })
    expect(calls.map((entry) => [entry.target, entry.method, entry.params])).toEqual([
      [ALPHA.target, 'researchMirror.revoke', { id: 'mir_AAAAAAAAAAAA' }],
      [BETA.target, 'researchMirror.revoke', { id: 'mir_AAAAAAAAAAAA' }]
    ])
  })

  it('names where it is left when one end cannot be reached, and fails only when none took it', async () => {
    const beta = fakeCall((target) => {
      if (sameTarget(target, BETA.target)) {
        throw new Error('timed out')
      }
      return { revoked: true }
    })
    await expect(revokeResearchMirror(row, beta.call)).resolves.toEqual({ left: ['Beta'] })
    const none = fakeCall(() => {
      throw new Error('timed out')
    })
    await expect(revokeResearchMirror(row, none.call)).rejects.toThrow('timed out')
  })
})

describe('caps', () => {
  it('reads `up to 4 GPUs · 12 h`, and nothing for a mirror with no caps', () => {
    expect(researchMirrorCapsText({ maxGpus: 4, maxHours: 12 })).toBe('up to 4 GPUs · 12 h')
    expect(researchMirrorCapsText({ maxGpus: 1, maxHours: null })).toBe('up to 1 GPU')
    expect(researchMirrorCapsText({ maxGpus: 0, maxHours: 2 })).toBe('no GPUs · 2 h')
    expect(researchMirrorCapsText({ maxGpus: null, maxHours: null })).toBeNull()
  })
})
