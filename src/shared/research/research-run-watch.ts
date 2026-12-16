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
  'failed',
  /** Fired while Aster was not running: kept for the person, who wakes the agent on purpose
   *  (`research watch wake`). */
  'held',
  /** "When jobs end" is "Only notify me", so no agent is woken for it. */
  'skipped',
  /** Collected for a sweep, which wakes the agent once when its condition holds. */
  'in-sweep',
  /** The owner chat's tab was closed while its chat still exists: kept for the person, who
   *  reopens that chat or lets another chat take over (`parked` says why and since when). */
  'parked'
] as const

/** Why a wake-up waits for the person instead of reaching its chat. */
export const RESEARCH_WATCH_PARK_REASONS = ['owner-closed'] as const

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
    overdueNotifiedAt: isoTime.nullable().optional(),
    /** Why a pending event waits on purpose: its batch window, the per-hour wake-up limit, or
     *  a busy chat. Such waits are not "overdue". */
    waitingFor: z.enum(['window', 'rate', 'busy']).nullable().optional(),
    /** The person asked to wake the agent now: no window or limit applies. */
    released: z.boolean().optional(),
    /** Released by the person's Reopen or Takeover of a closed chat: an instruction, so it goes
     *  out even when "When jobs end" is "Only notify me". */
    personReleased: z.boolean().optional(),
    /** Set while `state` is `parked`: why, since when (its long life counts from here), and when
     *  the person was told, so they hear once per owner and pass. Kept on one that expired
     *  parked, which was already told; cleared when it is sent. */
    parked: z
      .object({
        reason: z.enum(RESEARCH_WATCH_PARK_REASONS),
        at: isoTime,
        notifiedAt: isoTime.nullable()
      })
      .nullable()
      .optional()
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

/** What a sweep wakes the agent for, once. */
export const RESEARCH_SWEEP_CONDITIONS = ['all-exit', 'any-exit', 'any-failed'] as const
export type ResearchSweepCondition = (typeof RESEARCH_SWEEP_CONDITIONS)[number]

/** Members of one `research watch --job a,b,c --on all-exit`: separate watches that report to
 *  one wake-up. */
export const researchWatchSweepSchema = z.object({
  id: z.string().regex(/^s-[a-z0-9]{6,32}$/),
  until: z.array(z.enum(RESEARCH_SWEEP_CONDITIONS)).min(1).max(RESEARCH_SWEEP_CONDITIONS.length),
  size: z.number().int().min(2).max(200)
})
export type ResearchWatchSweep = z.infer<typeof researchWatchSweepSchema>

/** What the chat that takes over a closed chat's watches is told first, once. */
export const researchWatchHandoverSchema = z.object({
  fromSessionId: z.string().min(1).max(256),
  /** The closed chat's name as its host recorded it. */
  fromChat: z.string().max(200).nullable(),
  /** That chat's last answer, trimmed, so the new agent knows what was promised. */
  lastMessage: z.string().max(800).nullable(),
  at: isoTime
})
export type ResearchWatchHandover = z.infer<typeof researchWatchHandoverSchema>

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
  /** Why Aster cancelled it on its own, e.g. `duplicate of w-…`; absent when an agent did. */
  cancelledReason: z.string().max(200).nullable().optional(),
  /** Set on the watches a sweep created; absent on a plain watch. */
  sweep: researchWatchSweepSchema.optional(),
  /** Another chat took this watch over from a closed one: its next wake-up first says so. */
  handover: researchWatchHandoverSchema.nullable().optional(),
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
