import {
  RESEARCH_INBOX_DECIDE_METHODS,
  RESEARCH_INBOX_ITEM_KINDS,
  researchInboxItemSchema,
  RESEARCH_RECORD_CHANGED_CODE,
  type ResearchInboxItem,
  type ResearchInboxItemKind
} from '../../../../shared/research/research-inbox'
import type { PhoneInboxHostApi } from './phone-inbox-host-api'

// Test fixtures shared by the unit tests and the e2e fake host: valid inbox items of every kind,
// and a paired-server stand-in that answers calls from a script.

export const FIXTURE_NOW = Date.parse('2026-12-15T12:00:00.000Z')

/** 32 lowercase hex characters, the shape the server lists. */
export function fixtureHash(seed: string): string {
  let hash = 0
  for (const char of seed) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  }
  return hash.toString(16).padStart(8, '0').repeat(4)
}

const REFS = {
  proposal: { experiment: 'lora-rank', proposal: 'proposal-3' },
  placement: { experiment: 'lora-rank', proposal: 'proposal-4' },
  mirror: { experiment: 'lora-rank', proposal: 'proposal-5', server: 'Beta' },
  plan: { plan: 'main-grid', revision: 2 },
  memory: { memory: 'mem-7' },
  'graph-node': { graph: 'sweep-a', node: 'review-gate' },
  'graph-stuck': { graph: 'sweep-a', node: 'train-b', stuckSeconds: 5400 },
  'claim-mismatch': { claim: 'claim-12', file: 'paper/main.tex', line: 214 },
  'claim-unbacked': { file: 'paper/main.tex', count: 3 },
  skeleton: { section: 'INTRO' },
  'watch-failure': { watch: 'w-9', run: 'lora-rank/run-4' },
  'watch-parked': { owner: 'session-closed', chat: 'Method section', jobs: 15, runs: 0 },
  escalation: {
    notice: 'notice-2',
    rule: 'loop-guard',
    paneKey: 'pane-1',
    agentSessionId: 'session-1'
  },
  'held-job': { jobId: '48213', gpus: 4, server: 'VEGA' },
  'remote-run-paused': { run: 'lora-rank/run-5', server: 'Beta' }
} as const satisfies Record<ResearchInboxItemKind, unknown>

const TITLES: Record<ResearchInboxItemKind, string> = {
  proposal: 'Rerun with seed 2',
  placement: 'Train rank 16 on Beta',
  mirror: 'Send Runs to Beta',
  plan: 'Main grid for the ablation',
  memory: 'Seed 3 diverges above lr 3e-4',
  'graph-node': 'Review the ablation before the sweep',
  'graph-stuck': 'train-b has not moved for 90 minutes',
  'claim-mismatch': 'Table 2 reports 84.1 but the Run says 83.7',
  'claim-unbacked': '3 numbers in paper/main.tex have no claim',
  skeleton: 'Introduction skeleton',
  'watch-failure': 'Watch w-9 could not wake its agent',
  'watch-parked': 'Results waiting for a closed chat',
  escalation: 'The agent repeated a failing step',
  'held-job': 'Job 48213 waits for GPU budget',
  'remote-run-paused': 'Results return when your Mac reconnects'
}

const URGENT = new Set<ResearchInboxItemKind>(['graph-node', 'placement', 'held-job'])

export function fixtureItem<K extends ResearchInboxItemKind>(
  kind: K,
  overrides: Partial<Pick<ResearchInboxItem, 'worktreeId' | 'projectName' | 'title' | 'at'>> & {
    contentHash?: string
    ref?: Record<string, unknown>
    urgency?: 'high' | 'normal'
  } = {}
): ResearchInboxItem {
  const worktreeId = overrides.worktreeId ?? 'repo-1::/work/lora'
  const ref = { ...REFS[kind], ...overrides.ref }
  const refKey = Object.values(ref)
    .filter((value) => typeof value === 'string' || typeof value === 'number')
    .join(':')
  // Why parsed: a fixture is a record the server would list, so it has to pass the contract.
  return researchInboxItemSchema.parse({
    id: `${kind}:${worktreeId}:${refKey}`,
    kind,
    worktreeId,
    projectName: overrides.projectName ?? 'lora',
    title: overrides.title ?? TITLES[kind],
    at: overrides.at ?? '2026-12-15T09:00:00.000Z',
    contentHash: overrides.contentHash ?? fixtureHash(`${kind}:${refKey}`),
    urgency: overrides.urgency ?? (URGENT.has(kind) ? 'high' : 'normal'),
    ref,
    decideMethod: RESEARCH_INBOX_DECIDE_METHODS[kind]
  })
}

/** One item of every kind, in the order the contract lists them. */
export function fixtureItemsOfEveryKind(): ResearchInboxItem[] {
  return RESEARCH_INBOX_ITEM_KINDS.map((kind) => fixtureItem(kind))
}

export class FixtureRpcError extends Error {
  constructor(
    readonly code: string,
    message = code
  ) {
    super(message)
    this.name = 'RuntimeRpcCallError'
  }
}

export const staleDecisionError = (): FixtureRpcError =>
  new FixtureRpcError(RESEARCH_RECORD_CHANGED_CODE, 'The record changed.')

export type FixtureCall = { hostId: string; method: string; params: unknown }
export type FixtureHostHandler = (method: string, params: unknown) => unknown

/**
 * A paired-server stand-in: each host answers from a handler, may be switched offline, and every
 * call is recorded. A handler throws to refuse (see FixtureRpcError).
 */
export function createFixtureHosts(
  hosts: Record<string, { name: string; active?: boolean; handler: FixtureHostHandler }>
): PhoneInboxHostApi & {
  calls: FixtureCall[]
  setOffline: (hostId: string, offline: boolean) => void
  setHandler: (hostId: string, handler: FixtureHostHandler) => void
} {
  const offline = new Set<string>()
  const handlers = new Map(Object.entries(hosts).map(([id, host]) => [id, host.handler]))
  const calls: FixtureCall[] = []
  return {
    calls,
    setOffline: (hostId, value) => {
      if (value) {
        offline.add(hostId)
      } else {
        offline.delete(hostId)
      }
    },
    setHandler: (hostId, handler) => {
      handlers.set(hostId, handler)
    },
    hosts: () =>
      Object.entries(hosts).map(([id, host], index) => ({
        id,
        name: host.name,
        active: host.active ?? index === 0
      })),
    call: async <T>(hostId: string, method: string, params?: unknown): Promise<T> => {
      calls.push({ hostId, method, params })
      if (offline.has(hostId)) {
        throw new FixtureRpcError('host_unreachable', 'Server not connected')
      }
      const handler = handlers.get(hostId)
      if (!handler) {
        throw new FixtureRpcError('method_not_found')
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a fixture answers with the shape its test scripted; the caller under test parses it.
      return handler(method, params) as T
    }
  }
}
