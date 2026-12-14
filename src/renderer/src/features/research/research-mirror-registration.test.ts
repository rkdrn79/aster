import { describe, expect, it, vi } from 'vitest'
import {
  RESEARCH_MIRROR_ID_PATTERN,
  RESEARCH_MIRROR_REQUEST_SCHEMA,
  type ResearchMirrorRequest
} from '../../../../shared/research/research-mirror'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import {
  findResearchMirrorServer,
  mintResearchMirrorId,
  registerResearchMirror,
  researchMirrorFormProblems,
  researchMirrorTerms,
  resolveResearchMirrorEnds,
  type ResearchMirrorCall,
  type ResearchMirrorServer
} from './research-mirror-registration'

const ALPHA: ResearchMirrorServer = { id: 'env-alpha', name: 'ALPHA' }
const BETA: ResearchMirrorServer = {
  id: 'env-2',
  name: 'GPU box',
  orcadDeployment: {
    sshTargetId: 'ssh-beta',
    sshTargetGeneration: 1,
    localPort: 41_000,
    remotePort: 6768
  }
}
const LABELS = new Map([['ssh-beta', 'Beta']])

const REQUEST: ResearchMirrorRequest = {
  schema: RESEARCH_MIRROR_REQUEST_SCHEMA,
  digest: '0123456789abcdef',
  server: 'beta',
  home: null,
  project: { name: 'lora', homePath: '/home/me/lora' },
  base: '/data/me/aster',
  datasets: { cifar10: '/data/shared/cifar10' },
  env: { conda: 'lora' },
  need: 'no-desktop'
}

const HOME: RuntimeClientTarget = { kind: 'environment', environmentId: 'env-alpha' }
const TARGET: RuntimeClientTarget = { kind: 'environment', environmentId: 'env-2' }
const TERMS = researchMirrorTerms(
  REQUEST,
  { base: '/data/me/aster', maxGpus: '', maxHours: '' },
  'ALPHA'
)
const ADMITTED = {
  mirror: {
    ...TERMS,
    id: 'mir_AAAAAAAAAAAA',
    createdAt: '2026-12-14T09:00:00.000Z',
    role: 'target'
  },
  connection: { endpoint: 'wss://relay.example/b', hostPublicKeyB64: 'a2V5', deviceToken: 'tok' }
}

/** A fake runtime: each method answers or throws as the test says, and every call is kept. */
function fakeCall(answers: Record<string, (params: unknown) => unknown>) {
  const calls: { target: RuntimeClientTarget; method: string; params: unknown }[] = []
  // Why an untyped mock: it stands in for every result type the generic call can return.
  const call: ResearchMirrorCall = vi
    .fn()
    .mockImplementation(async (target: RuntimeClientTarget, method: string, params: unknown) => {
      calls.push({ target, method, params })
      const answer = answers[method]
      if (!answer) {
        throw new Error(`unexpected ${method}`)
      }
      return answer(params)
    })
  return { call, calls }
}

describe('mirror ids', () => {
  it('mints `mir_` and 12 base64url characters from random bytes', () => {
    expect(mintResearchMirrorId()).toMatch(RESEARCH_MIRROR_ID_PATTERN)
    const fill = (bytes: Uint8Array<ArrayBuffer>): Uint8Array => bytes.fill(255)
    expect(mintResearchMirrorId(fill)).toBe(`mir_${'_'.repeat(12)}`)
    const counting = (bytes: Uint8Array<ArrayBuffer>): Uint8Array => bytes.map((_, index) => index)
    expect(mintResearchMirrorId(counting)).toBe('mir_ABCDEFGHIJKL')
  })
})

describe('finding the server the agent named', () => {
  it('matches the name the person gave it, then the SSH host it runs on, ignoring case', () => {
    expect(findResearchMirrorServer('alpha', [ALPHA, BETA], LABELS)).toBe(ALPHA)
    expect(findResearchMirrorServer(' gpu BOX ', [ALPHA, BETA], LABELS)).toBe(BETA)
    expect(findResearchMirrorServer('BETA', [ALPHA, BETA], LABELS)).toBe(BETA)
    expect(findResearchMirrorServer('ssh-beta', [ALPHA, BETA], new Map())).toBe(BETA)
    expect(findResearchMirrorServer('GAMMA', [ALPHA, BETA], LABELS)).toBeNull()
  })

  it('prefers a server named so over one whose SSH host is', () => {
    const named: ResearchMirrorServer = { id: 'env-3', name: 'Beta' }
    expect(findResearchMirrorServer('beta', [BETA, named], LABELS)).toBe(named)
  })

  it('resolves the chat’s home server and the target, and says why it cannot', () => {
    const input = { environments: [ALPHA, BETA], sshTargetLabels: LABELS }
    expect(
      resolveResearchMirrorEnds({ ...input, hostId: 'runtime:env-alpha', server: 'Beta' })
    ).toEqual({
      home: HOME,
      homeName: 'ALPHA',
      target: TARGET
    })
    expect(resolveResearchMirrorEnds({ ...input, hostId: 'local', server: 'Beta' })).toEqual({
      home: { kind: 'local' },
      homeName: null,
      target: TARGET
    })
    expect(
      resolveResearchMirrorEnds({ ...input, hostId: 'runtime:env-alpha', server: 'GAMMA' })
    ).toEqual({
      problem: 'Aster does not know a server named GAMMA. Connect to it once, then register again'
    })
    expect(
      resolveResearchMirrorEnds({ ...input, hostId: 'runtime:env-2', server: 'Beta' })
    ).toEqual({
      problem: 'The project is already on Beta; it needs no mirror there'
    })
    expect(
      resolveResearchMirrorEnds({ ...input, hostId: 'ssh:alpha', server: 'Beta' })
    ).toHaveProperty('problem')
  })
})

describe('the card’s form', () => {
  it('needs an absolute folder and whole-number caps in range', () => {
    expect(researchMirrorFormProblems({ base: '/data/me', maxGpus: '', maxHours: '' })).toEqual({})
    expect(researchMirrorFormProblems({ base: '', maxGpus: '', maxHours: '' }).base).toBe(
      'Name a folder on the server'
    )
    expect(researchMirrorFormProblems({ base: 'data/me', maxGpus: '', maxHours: '' }).base).toBe(
      'Use a full path that starts with /'
    )
    expect(
      researchMirrorFormProblems({ base: '/data/../etc', maxGpus: '', maxHours: '' }).base
    ).toBe('Use a plain path, without .. or line breaks')
    const caps = researchMirrorFormProblems({ base: '/d', maxGpus: '2.5', maxHours: '0' })
    expect(caps.maxGpus).toBe('A whole number from 0 to 64')
    expect(caps.maxHours).toBe('A whole number from 1 to 720')
    expect(researchMirrorFormProblems({ base: '/d', maxGpus: '0', maxHours: '720' })).toEqual({})
  })

  it('turns the request and the edits into the terms both servers keep', () => {
    const terms = researchMirrorTerms(
      REQUEST,
      { base: ' /scratch/me ', maxGpus: '4', maxHours: '12' },
      'ALPHA'
    )
    expect(terms).toEqual({
      project: { name: 'lora', homePath: '/home/me/lora' },
      home: { label: 'ALPHA' },
      target: { label: 'beta' },
      base: '/scratch/me',
      datasets: { cifar10: '/data/shared/cifar10' },
      env: { conda: 'lora' },
      maxGpus: 4,
      maxHours: 12
    })
    expect(
      researchMirrorTerms(REQUEST, { base: '/d', maxGpus: '', maxHours: '' }, 'ALPHA')
    ).toMatchObject({ maxGpus: null, maxHours: null })
  })
})

describe('registering a mirror', () => {
  it('admits it on the target, then adopts the target’s copy on the home server', async () => {
    const adopted = { ...ADMITTED.mirror, role: 'home' }
    const { call, calls } = fakeCall({
      'researchMirror.admit': () => ADMITTED,
      'researchMirror.adopt': () => ({ mirror: adopted })
    })
    const mirror = await registerResearchMirror(
      { home: HOME, target: TARGET, terms: TERMS, server: 'Beta', id: 'mir_AAAAAAAAAAAA' },
      call
    )
    expect(mirror).toBe(adopted)
    expect(calls.map((entry) => [entry.target, entry.method])).toEqual([
      [TARGET, 'researchMirror.admit'],
      [HOME, 'researchMirror.adopt']
    ])
    expect(calls[0]?.params).toEqual({ id: 'mir_AAAAAAAAAAAA', terms: TERMS })
    const { role: _role, ...agreed } = ADMITTED.mirror
    expect(calls[1]?.params).toEqual({ mirror: agreed, connection: ADMITTED.connection })
  })

  it('mints an id when none is given', async () => {
    const { call, calls } = fakeCall({
      'researchMirror.admit': () => ADMITTED,
      'researchMirror.adopt': () => ({ mirror: ADMITTED.mirror })
    })
    await registerResearchMirror({ home: HOME, target: TARGET, terms: TERMS, server: 'Beta' }, call)
    expect(calls[0]?.params).toEqual({
      id: expect.stringMatching(RESEARCH_MIRROR_ID_PATTERN),
      terms: TERMS
    })
  })

  it('stops before the home server when the target refuses', async () => {
    const { call, calls } = fakeCall({
      'researchMirror.admit': () => {
        throw new Error('Phone access is off on Beta. Turn it on, then register again.')
      }
    })
    await expect(
      registerResearchMirror({ home: HOME, target: TARGET, terms: TERMS, server: 'Beta' }, call)
    ).rejects.toThrow('Phone access is off on Beta')
    expect(calls.map((entry) => entry.method)).toEqual(['researchMirror.admit'])
  })

  it('takes the target’s half back when the home server refuses, and passes on why', async () => {
    const revoke = vi.fn(() => ({ revoked: true }))
    const { call, calls } = fakeCall({
      'researchMirror.admit': () => ADMITTED,
      'researchMirror.adopt': () => {
        throw new Error('ALPHA uses another relay than Beta.')
      },
      'researchMirror.revoke': revoke
    })
    await expect(
      registerResearchMirror(
        { home: HOME, target: TARGET, terms: TERMS, server: 'Beta', id: 'mir_AAAAAAAAAAAA' },
        call
      )
    ).rejects.toThrow('ALPHA uses another relay than Beta.')
    expect(calls.map((entry) => [entry.target, entry.method])).toEqual([
      [TARGET, 'researchMirror.admit'],
      [HOME, 'researchMirror.adopt'],
      [TARGET, 'researchMirror.revoke']
    ])
    expect(revoke).toHaveBeenCalledWith({ id: 'mir_AAAAAAAAAAAA' })
  })

  it('says where the mirror is left when taking it back fails too', async () => {
    const { call } = fakeCall({
      'researchMirror.admit': () => ADMITTED,
      'researchMirror.adopt': () => {
        throw new Error('Phone access is off on ALPHA.')
      },
      'researchMirror.revoke': () => {
        throw new Error('timed out')
      }
    })
    await expect(
      registerResearchMirror({ home: HOME, target: TARGET, terms: TERMS, server: 'Beta' }, call)
    ).rejects.toThrow(
      'Phone access is off on ALPHA. Beta still lists the mirror; revoke it in Settings, Research'
    )
  })
})
