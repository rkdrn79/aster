// Why: approving a mirror card from the phone recorded "approved" and registered nothing, so the
// agent ran again into the same missing mirror and the harness kept pointing at that card
// (docs/ASTER-MAC-OFF.md item 10). The host now refuses that approval before anything is recorded.
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addProposal } from '../../../research-harness/research-proposals.mjs'
import { createExperiment } from '../../../research-harness/research-project.mjs'
import { RESEARCH_RECORD_CHANGED_CODE } from '../../../shared/research/research-inbox'
import {
  createResearchMirrorStore,
  type ResearchMirrorStore
} from '../mirror/research-mirror-store'
import type { ResearchProjectRoot } from '../research-project-files'
import { proposalAsListed, researchContentHash } from './research-decision-binding'
import { guardResearchProposalDecision } from './research-proposal-decision-guard'

let parent: string
let project: string
let root: ResearchProjectRoot
let store: ResearchMirrorStore

const ledger = () =>
  readFile(join(project, '.aster', 'experiments', 'lora', 'proposals.jsonl'), 'utf8')

const registration = () => ({
  schema: 'aster_mirror_request/v1',
  digest: 'a1b2c3d4e5f60718',
  server: 'Beta',
  home: 'ALPHA',
  project: { name: 'proj', homePath: project },
  base: '/scratch/me',
  datasets: {},
  env: {},
  need: 'no-desktop'
})

async function registerHomeMirror(): Promise<void> {
  await store.update((mirrors) => [
    ...mirrors,
    {
      role: 'home',
      id: 'mir_abcdefghijkl',
      createdAt: '2026-12-15T00:00:00.000Z',
      project: { name: 'proj', homePath: project },
      home: { label: 'ALPHA' },
      target: { label: 'Beta' },
      base: '/scratch/me',
      datasets: {},
      env: {},
      maxGpus: null,
      maxHours: null,
      connection: { endpoint: 'wss://relay.example', hostPublicKeyB64: 'key', deviceToken: 'tok' }
    }
  ])
}

beforeEach(async () => {
  // Why: the harness records an agent's identity from these; this test is neither.
  for (const name of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'AI_AGENT', 'CODEX_THREAD_ID']) {
    vi.stubEnv(name, '')
  }
  parent = await realpath(await mkdtemp(join(tmpdir(), 'aster-proposal-guard-')))
  project = join(parent, 'proj')
  await mkdir(project)
  await createExperiment(project, 'lora')
  root = { path: project, authorize: async (path) => path }
  store = createResearchMirrorStore(() => join(parent, 'research-mirrors.json'))
  const common = {
    experiment: 'lora',
    rationale: 'r',
    command: 'aster research run exec --on beta'
  }
  await addProposal(project, {
    ...common,
    title: 'Register a mirror on Beta',
    mirror: registration()
  })
  await addProposal(project, { ...common, title: 'Rerun seed 2' })
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(parent, { recursive: true, force: true })
})

describe('a person’s proposal decision on the host', () => {
  it('refuses approving a mirror card while no mirror is registered, and records nothing', async () => {
    const before = await ledger()
    await expect(
      guardResearchProposalDecision(
        root,
        { experiment: 'lora', id: 'proposal-1', decision: 'approved' },
        store
      )
    ).rejects.toThrow(/registers a mirror on Beta, and none is registered yet/u)
    expect(await ledger()).toBe(before)
  })

  it('lets the person decline a mirror card, and approve it once the mirror exists', async () => {
    await expect(
      guardResearchProposalDecision(
        root,
        { experiment: 'lora', id: 'proposal-1', decision: 'rejected' },
        store
      )
    ).resolves.toBeUndefined()
    await registerHomeMirror()
    await expect(
      guardResearchProposalDecision(
        root,
        { experiment: 'lora', id: 'proposal-1', decision: 'approved' },
        store
      )
    ).resolves.toBeUndefined()
  })

  it('binds a decision to the proposal as the person saw it', async () => {
    const seen = researchContentHash(await proposalAsListed(root, 'lora', 'proposal-2'))
    await expect(
      guardResearchProposalDecision(
        root,
        { experiment: 'lora', id: 'proposal-2', decision: 'approved', expectedHash: seen },
        store
      )
    ).resolves.toBeUndefined()
    await expect(
      guardResearchProposalDecision(
        root,
        {
          experiment: 'lora',
          id: 'proposal-2',
          decision: 'rejected',
          expectedHash: '0'.repeat(32)
        },
        store
      )
    ).rejects.toMatchObject({ code: RESEARCH_RECORD_CHANGED_CODE })
    await expect(
      guardResearchProposalDecision(
        root,
        { experiment: 'lora', id: 'proposal-9', decision: 'approved', expectedHash: seen },
        store
      )
    ).rejects.toMatchObject({ code: RESEARCH_RECORD_CHANGED_CODE })
  })
})

describe('the content hash', () => {
  it('is the same for the same record whatever its key order, and 32 hex characters', () => {
    const a = researchContentHash({
      id: 'p',
      decision: null,
      nested: { b: 1, a: [2, { d: 3, c: 4 }] }
    })
    const b = researchContentHash({
      nested: { a: [2, { c: 4, d: 3 }], b: 1 },
      decision: null,
      id: 'p'
    })
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{32}$/u)
    expect(researchContentHash({ id: 'p', extra: undefined })).toBe(
      researchContentHash({ id: 'p' })
    )
    expect(researchContentHash({ id: 'p' })).not.toBe(researchContentHash({ id: 'q' }))
  })
})
