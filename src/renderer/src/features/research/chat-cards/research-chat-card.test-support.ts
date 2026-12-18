import type { ExperimentRecord } from '../../../../../shared/research/research-records'
import type { ResearchProposal } from '../../../../../shared/research/research-proposals'
import {
  RESEARCH_PLACEMENT_SCHEMA,
  type ResearchPlacement
} from '../../../../../shared/research/research-remote-run'
import type { ResearchClaimAudit } from '../../../../../shared/research/research-harness-results'
import type { WritingSkeleton } from '../../../../../shared/research/research-writing-results'
import type { ResearchRunWatchSummary } from '../../../../../shared/research/research-run-agent-status'
import type {
  RebuttalPaperChange,
  RebuttalReplyProposal
} from '../../../../../research-harness/research-rebuttal-records.mjs'
import { newRebuttalMeta } from '../../../../../research-harness/research-rebuttal-model.mjs'
import type { FigureTurn, FigureTurnEntry } from '../research-figure-turn'
import type { FigureTarget } from '../research-figures-export'
import type { ResearchChatCardChat } from './research-chat-card-types'

export const TEST_CHAT: ResearchChatCardChat = {
  sessionId: 'chat-1',
  hostId: 'local',
  workspaceId: 'wt-1',
  workspacePath: '/proj'
}

export const AT = Date.parse('2026-12-14T09:00:00.000Z')

export function testExperiment(overrides: Partial<ExperimentRecord> = {}): ExperimentRecord {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'LoRA rank sweep',
    projectId: null,
    workspaceId: 'wt-1',
    workspacePath: '/proj',
    hostId: 'local',
    catalogSlug: 'lora-r16',
    archived: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides
  }
}

export function testProposal(overrides: Partial<ResearchProposal> = {}): ResearchProposal {
  return {
    id: 'p-1',
    at: '2026-12-14T09:00:00.000Z',
    experiment: 'lora-r16',
    title: 'Rerun with seed 2',
    rationale: 'The first seed landed far from the other two.',
    command: 'run exec --name seed-2 -- python train.py --seed 2',
    cwd: null,
    configChanges: { seed: 2 },
    findings: [],
    runs: [],
    state: 'pending',
    decision: null,
    launchedRun: null,
    needsCode: false,
    handoff: null,
    ...overrides
  }
}

const NO_FIGURES = { gpusTotal: null, gpusFree: null, pendingJobs: null, waitSeconds: null }
const placementServer = (
  overrides: Partial<ResearchPlacement['servers'][number]>
): ResearchPlacement['servers'][number] => ({
  name: 'Server',
  home: false,
  chosen: false,
  state: 'ok',
  line: '',
  ...NO_FIGURES,
  ...overrides
})

/** A Run that wants 2 GPUs for 4 h on Beta, where ALPHA (the agent's server) is full. */
export function testPlacement(overrides: Partial<ResearchPlacement> = {}): ResearchPlacement {
  return {
    schema: RESEARCH_PLACEMENT_SCHEMA,
    digest: 'sha256:abc',
    server: 'Beta',
    home: 'ALPHA',
    gpus: 2,
    timeLimit: '4:00:00',
    reasons: ['gpus', 'time'],
    commit: 'abc1234def5678',
    dirty: false,
    runDirectory: '/data/.aster-remote/proj/seed-2',
    servers: [
      placementServer({
        name: 'ALPHA',
        home: true,
        gpusTotal: 8,
        gpusFree: 0,
        pendingJobs: 5,
        waitSeconds: 10_800,
        line: 'ALPHA 0/8 free, ~3 h wait'
      }),
      placementServer({
        name: 'Beta',
        chosen: true,
        gpusTotal: 8,
        gpusFree: 4,
        pendingJobs: 0,
        waitSeconds: 0,
        line: 'Beta 4/8 free'
      }),
      placementServer({ name: 'GAMMA', state: 'unreachable', line: 'GAMMA not reachable' })
    ],
    data: [
      { id: 'cifar10', present: true },
      { id: 'imagenet', present: false }
    ],
    ...overrides
  }
}

export function testClaim(overrides: Partial<ResearchClaimAudit> = {}): ResearchClaimAudit {
  return {
    id: 'c3',
    text: 'LoRA rank 16 reaches 83.0% accuracy.',
    status: 'mismatch',
    reasons: [],
    evidence: [
      {
        run: 'lora-r16/seed-42',
        metric: 'acc',
        split: 'val',
        role: 'stated',
        status: 'mismatch',
        recordedValue: 0.83,
        currentValue: 0.841,
        formatted: null,
        format: 'percent:1'
      }
    ],
    manuscript: { file: 'paper/main.tex', values: [{ found: true, line: 12 }] },
    location: { file: 'paper/main.tex', line: 12 },
    ...overrides
  }
}

export function testSkeleton(overrides: Partial<WritingSkeleton> = {}): WritingSkeleton {
  return {
    section: 'intro',
    path: '.aster/writing/intro.skeleton.md',
    status: 'draft',
    lines: [
      { key: 'GAP', text: 'Streaming LLMs collapse past the training length.', required: true },
      { key: 'WHY-NOT', text: 'Window attention drops the first tokens.', required: true },
      { key: 'INSIGHT', text: 'Models park attention on the first tokens.', required: true },
      { key: 'APPROACH', text: 'Keep four initial tokens and a window.', required: true },
      { key: 'EVIDENCE', text: 'Stable perplexity to 4M tokens (claim c3).', required: true }
    ],
    missing: [],
    notes: '',
    review: true,
    updatedAt: '2026-12-14T08:00:00.000Z',
    updatedBy: 'agent',
    confirmedAt: null,
    confirmedBy: null,
    confirmedQuote: null,
    ...overrides
  }
}

export function testWatch(
  deliveryState: 'pending' | 'delivered' | 'no-owner' | 'expired' | 'failed' | 'parked',
  overrides: Partial<ResearchRunWatchSummary> = {}
): ResearchRunWatchSummary {
  return {
    id: 'w-abc123',
    kind: 'run',
    run: 'lora-r16/seed-42',
    job: null,
    targetId: null,
    host: 'local',
    projectPath: '/proj',
    conditions: ['failed'],
    notify: 'self',
    owner: 'chat chat-1',
    message: null,
    state: 'done',
    createdAt: '2026-12-14T07:00:00.000Z',
    endedAt: '2026-12-14T08:30:00.000Z',
    lastCheckedAt: null,
    lastError: null,
    fired: [
      {
        condition: 'failed',
        implicit: false,
        firedAt: '2026-12-14T08:30:00.000Z',
        evidence: 'exit 1',
        delivery: {
          state: deliveryState,
          attempts: 3,
          lastAttemptAt: '2026-12-14T08:31:00.000Z',
          deliveredAt: null,
          detail: deliveryState === 'failed' ? 'The chat refused it' : null
        }
      }
    ],
    ...overrides
  }
}

export const TEST_FIGURE_TARGET: FigureTarget = {
  owner: { hostId: 'local', workspaceId: 'wt-1', workspacePath: '/proj' },
  folder: '.aster/figures',
  slug: 'fig-main'
}

export function testReplyProposal(
  overrides: Partial<RebuttalReplyProposal> = {}
): RebuttalReplyProposal {
  return {
    id: 'rp-1',
    slot: 'C1',
    kind: 'replace',
    applied: false,
    base: 'Our current reply.',
    text: 'Our improved reply.',
    find: null,
    replace: null,
    turn: null,
    request: 'Tighten the reply',
    at: '2026-12-14T08:00:00.000Z',
    ...overrides
  }
}

export function testPaperChange(overrides: Partial<RebuttalPaperChange> = {}): RebuttalPaperChange {
  return {
    id: 'pc-1',
    cluster: 'C1',
    promise: null,
    file: 'paper/main.tex',
    find: 'accuracy of 83%',
    replace: 'accuracy of 84.1%',
    why: 'The new seed moved it',
    status: 'pending',
    at: '2026-12-14T08:10:00.000Z',
    decidedAt: null,
    ...overrides
  }
}

/** The rebuttal as the cards read it: one reply C1 holding `response`. */
export function testRebuttal(input: {
  proposals?: RebuttalReplyProposal[]
  paperChanges?: RebuttalPaperChange[]
  issues?: string[]
}) {
  const meta = newRebuttalMeta({ name: 'ICLR 2027', now: '2026-12-01T00:00:00.000Z' })
  return {
    issues: input.issues ?? [],
    proposals: input.proposals ?? [],
    paperChanges: input.paperChanges ?? [],
    bundle: {
      meta,
      points: [],
      promises: [],
      clusters: [
        {
          id: 'C1',
          title: 'Seed variance',
          points: [],
          action: 'text' as const,
          status: 'drafting' as const,
          plan: '',
          experiment: null,
          manuscript: null,
          response: 'Our current reply.',
          author: null,
          general: false
        }
      ]
    }
  }
}

/** The Figure agent's finished turn in chat-1 that changed three elements. */
export function testFigureEntry(
  overrides: Partial<FigureTurn> = {},
  barDismissed = false
): FigureTurnEntry {
  return {
    turn: {
      id: 7,
      sessionId: 'chat-1',
      target: TEST_FIGURE_TARGET,
      request: 'Make the arrows orthogonal',
      prompt: 'Make the arrows orthogonal',
      scope: { hostId: 'local', workspaceId: 'wt-1' },
      startedAt: AT,
      beforeText: '{"elements":[]}',
      beforeId: null,
      phase: 'done',
      round: 1,
      checks: 1,
      sawWorking: true,
      lastTool: null,
      diff: { added: ['a'], changed: ['b', 'c'], removed: [] },
      error: null,
      ...overrides
    },
    barDismissed,
    showChanges: false,
    flash: null,
    openedAt: null
  }
}
