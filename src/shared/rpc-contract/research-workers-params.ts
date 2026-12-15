import { z } from 'zod'
import { researchExpectedHashSchema } from '../research/research-inbox'
import { WorktreeSelector } from './files-target-params'

// `researchWorkers.*` (src/shared/research/research-inbox.ts): agents a host starts for a project,
// such as the art director, and the ones the person starts from the phone. Workstream B owns them.

const experiment = z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N}-]{0,63}$/u)
const runReference = z.string().trim().min(3).max(160)

/** A read: the host's worker ledger for one workspace, or every workspace it shows. */
export const ResearchWorkersListParams = z.object({
  worktree: z.string().min(1).max(4096).optional()
})

/** What a person-started worker works on, per kind (`RESEARCH_PERSON_WORKER_KINDS`). */
export const ResearchWorkerTarget = z.discriminatedUnion('kind', [
  /** Implement an approved `needsCode` proposal in a Workbench chat. */
  z.object({
    kind: z.literal('implement'),
    experiment,
    proposal: z.string().regex(/^proposal-[1-9]\d{0,8}$/u)
  }),
  /** Start the experiment loop with the limits the desktop's form asks for. */
  z.object({
    kind: z.literal('loop'),
    experiment,
    objective: z.string().trim().min(1).max(2000),
    metric: z.string().trim().min(1).max(200),
    direction: z.enum(['minimize', 'maximize']),
    maxRuns: z.number().int().min(1).max(1000),
    maxHours: z
      .number()
      .min(0.1)
      .max(24 * 30),
    maxParallel: z.number().int().min(1).max(64),
    gpuPolicy: z.string().trim().min(1).max(200)
  }),
  /** Judge sample outputs: one Run against another, or each Run alone. */
  z.object({
    kind: z.literal('sample-judge'),
    experiment,
    mode: z.enum(['pairwise', 'single']),
    runs: z.array(runReference).min(1).max(8)
  }),
  /** Debate agents for some reviewers of one rebuttal. */
  z.object({
    kind: z.literal('rebuttal-reviewers'),
    rebuttal: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/u),
    reviewers: z.array(z.string().trim().min(1).max(80)).min(1).max(12)
  })
])

/**
 * Person-only. `expectedHash` binds the start to the record it acts on as the person saw it (the
 * proposal for `implement`); the host refuses it with `research_record_changed` when it differs.
 */
export const ResearchWorkersStartParams = WorktreeSelector.extend({
  target: ResearchWorkerTarget,
  expectedHash: researchExpectedHashSchema
})
