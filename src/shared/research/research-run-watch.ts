import { z } from 'zod'
import { RESEARCH_RUN_EXECUTION_STATES, RESEARCH_RUN_JOB_STATES } from './research-run-manifest'
import { MAX_RESEARCH_WATCH_CONDITIONS } from './research-run-watch-conditions'

const isoTime = z.iso.datetime({ offset: true })

export const RESEARCH_WATCH_DELIVERY_STATES = [
  'pending',
  'delivered',
  'no-owner',
  'expired',
  /** The owner refused it in a way no retry can change (the chat is gone, closed, or its agent
   *  rejected the message); `detail` says which. */
  'failed'
] as const

const runStateSchema = z.object({
  execution: z.enum(RESEARCH_RUN_EXECUTION_STATES).nullable(),
  executionSource: z.string().max(64).nullable(),
  job: z.enum(RESEARCH_RUN_JOB_STATES).nullable(),
  jobReason: z.string().max(500).nullable()
})
export type ResearchWatchRunState = z.infer<typeof runStateSchema>

export const researchWatchEventSchema = z.object({
  condition: z.string().min(1).max(300),
  /** Fired because the Run ended though no terminal condition was asked for. */
  implicit: z.boolean(),
  firedAt: isoTime,
  evidence: z.string().max(600),
  runState: runStateSchema,
  lastMetrics: z.string().max(400).nullable(),
  notifiedAt: isoTime.nullable(),
  delivery: z.object({
    state: z.enum(RESEARCH_WATCH_DELIVERY_STATES),
    attempts: z.number().int().nonnegative(),
    lastAttemptAt: isoTime.nullable(),
    deliveredAt: isoTime.nullable(),
    detail: z.string().max(400).nullable(),
    /** The chat operation id of the latest attempt. Absent on events only an older build tried,
     *  whose ids every chat refused; those get one more try after the update. */
    operationId: z.string().max(64).nullable().optional(),
    /** When the "still not delivered" notification went out, so it goes out once. */
    overdueNotifiedAt: isoTime.nullable().optional()
  })
})
export type ResearchWatchEvent = z.infer<typeof researchWatchEventSchema>

export const researchWatchOwnerSchema = z.object({
  terminalHandle: z.string().min(1).max(256).nullable(),
  paneKey: z.string().min(1).max(256).nullable(),
  agentSessionId: z.string().min(1).max(256).nullable()
})
export type ResearchWatchOwner = z.infer<typeof researchWatchOwnerSchema>

const fileCursorSchema = z.object({
  offset: z.number().int().nonnegative(),
  size: z.number().int().nonnegative().nullable(),
  mtimeMs: z.number().nonnegative().nullable()
})
export type ResearchWatchFileCursor = z.infer<typeof fileCursorSchema>

/** Fields every watch has, whatever it watches. */
const watchCommonShape = {
  id: z.string().regex(/^w-[a-z0-9]{6,32}$/),
  createdAt: isoTime,
  conditions: z.array(z.string().min(1).max(300)).min(1).max(MAX_RESEARCH_WATCH_CONDITIONS),
  notify: z.enum(['self', 'none']),
  message: z.string().max(1000).nullable(),
  owner: researchWatchOwnerSchema.nullable(),
  state: z.enum(['active', 'done', 'cancelled']),
  endedAt: isoTime.nullable(),
  logCursor: fileCursorSchema,
  lastProgressAt: isoTime,
  lastCheckedAt: isoTime.nullable(),
  lastError: z.string().max(500).nullable(),
  fired: z.array(researchWatchEventSchema).max(MAX_RESEARCH_WATCH_CONDITIONS + 1)
}

export const researchRunWatchSchema = z.object({
  /** Absent on watches saved before plain-job watches existed. */
  kind: z.literal('run').optional(),
  ...watchCommonShape,
  run: z.object({
    targetId: z.string().min(1).max(512).nullable(),
    /** SSH host label when created, for messages after the host is renamed or removed. */
    hostLabel: z.string().max(200).nullable(),
    projectPath: z.string().min(1).max(4096),
    experiment: z.string().min(1).max(64),
    runId: z.string().min(1).max(64)
  }),
  metricsCursor: fileCursorSchema,
  lastMetrics: z.string().max(400).nullable(),
  runState: runStateSchema.nullable()
})
export type ResearchRunWatch = z.infer<typeof researchRunWatchSchema>

/** A plain SLURM job as the last sacct/squeue read reported it. */
const jobStateSchema = z.object({
  state: z.enum(RESEARCH_RUN_JOB_STATES),
  rawState: z.string().max(120),
  reason: z.string().max(500).nullable(),
  exitCode: z.number().int().nullable(),
  signal: z.number().int().nullable(),
  startedAt: z.string().max(64).nullable(),
  endedAt: z.string().max(64).nullable(),
  elapsed: z.string().max(64).nullable()
})
export type ResearchWatchJobState = z.infer<typeof jobStateSchema>

/** `research watch --job`: a SLURM job that is not (or not yet) an Aster Run. */
export const researchJobWatchSchema = z.object({
  kind: z.literal('job'),
  ...watchCommonShape,
  job: z.object({
    /** SSH target id, or null for the host this runtime runs on. */
    targetId: z.string().min(1).max(512).nullable(),
    hostLabel: z.string().max(200).nullable(),
    jobId: z.string().min(1).max(64),
    name: z.string().max(200).nullable(),
    /** StdOut from `scontrol show job`, placeholders expanded; null when SLURM did not say. */
    stdoutPath: z.string().max(4096).nullable(),
    workDir: z.string().max(4096).nullable()
  }),
  jobState: jobStateSchema.nullable(),
  /** The newest stdout lines read, for the wake message. */
  logTail: z.array(z.string().max(300)).max(5)
})
export type ResearchJobWatch = z.infer<typeof researchJobWatchSchema>

export type ResearchWatch = ResearchRunWatch | ResearchJobWatch

export function isResearchJobWatch(watch: ResearchWatch): watch is ResearchJobWatch {
  return watch.kind === 'job'
}

export const researchRunWatchDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().nonnegative().optional(),
  // Why a union inside schemaVersion 1: Run watches saved before job watches parse unchanged.
  watches: z.array(z.union([researchRunWatchSchema, researchJobWatchSchema])).max(2000)
})
export type ResearchRunWatchDocument = z.infer<typeof researchRunWatchDocumentSchema>

export function emptyResearchRunWatchDocument(): ResearchRunWatchDocument {
  return { schemaVersion: 1, revision: 0, watches: [] }
}
