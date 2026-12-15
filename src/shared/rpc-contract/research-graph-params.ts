import { z } from 'zod'
import { researchExpectedHashSchema } from '../research/research-inbox'

// `researchGraph.*`: research graphs on the host that owns the project. The CLI names the project by
// `project`/`cwd` on this host (`aster research graph …`); the app names it by its `worktree`
// selector. Decisions on a human node (decide, retry) are the person's, from a paired app; this
// host's own CLI, where agents run, is refused (research-person-caller.ts).

const graphId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/u)
const nodeId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/u)
const path = z.string().min(1).max(4096)
const note = z.string().trim().max(600).nullable().optional()

const ResearchGraphTarget = z.object({
  worktree: z.string().min(1).max(4096).optional(),
  project: path.optional(),
  cwd: path.optional()
})

/** The chat that runs the command; Aster wakes it with the graph's updates. */
const ResearchGraphCaller = z
  .object({
    terminalHandle: z.string().min(1).max(256).optional(),
    paneKey: z.string().min(1).max(256).optional(),
    agentSessionId: z.string().min(1).max(256).optional(),
    provider: z.string().min(1).max(64).optional()
  })
  .optional()

export const ResearchGraphDefineParams = ResearchGraphTarget.extend({
  definition: z.unknown(),
  replace: z.boolean().optional(),
  owner: ResearchGraphCaller
})

export const ResearchGraphTrackParams = ResearchGraphTarget.extend({
  id: graphId,
  owner: ResearchGraphCaller
})

export const ResearchGraphListParams = ResearchGraphTarget.extend({ id: graphId.optional() })

export const ResearchGraphReportParams = ResearchGraphTarget.extend({
  id: graphId.optional(),
  maxChars: z.number().int().min(1000).max(40_000).optional()
})

export const ResearchGraphRepairParams = ResearchGraphTarget.extend({
  id: graphId,
  node: nodeId,
  nodes: z.array(z.unknown()).max(24).optional(),
  owner: ResearchGraphCaller
})

export const ResearchGraphExtendParams = ResearchGraphTarget.extend({
  id: graphId,
  nodes: z.array(z.unknown()).min(1).max(24),
  owner: ResearchGraphCaller
})

export const ResearchGraphCancelParams = ResearchGraphTarget.extend({
  id: graphId,
  node: nodeId.optional(),
  reason: note,
  owner: ResearchGraphCaller
})

export const ResearchGraphSettleParams = ResearchGraphTarget.extend({
  id: graphId,
  node: nodeId,
  outcome: z.enum(['accepted', 'failed', 'blocked']),
  reason: note
})

export const ResearchGraphDecideParams = ResearchGraphTarget.extend({
  id: graphId,
  node: nodeId,
  decision: z.enum(['approved', 'rejected']),
  note,
  /** The node's hash as the person saw it (research-inbox.ts); a changed node is refused. */
  expectedHash: researchExpectedHashSchema
})

export const ResearchGraphRetryParams = ResearchGraphTarget.extend({
  id: graphId,
  node: nodeId,
  expectedHash: researchExpectedHashSchema
})
