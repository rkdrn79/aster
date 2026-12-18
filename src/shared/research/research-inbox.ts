import { z } from 'zod'
import type { ResearchRunExecutionState, ResearchRunJobState } from './research-run-manifest'

/**
 * The Mac-off contract (docs/ASTER-MAC-OFF.md §3, Day 0): what the host that owns a project
 * (orcad on a server, desktop main for this computer's projects) tells the person about, how the
 * person answers it from any paired client, and the host events the attention service listens to.
 *
 * Rules every method here keeps:
 * - Decisions are the person's. A deciding method refuses this host's own CLI (`local-cli`, where
 *   agents run) and a caller with no identity, and accepts `desktop` and `paired-device` callers
 *   (`requireResearchPerson`, src/main/research/research-person-caller.ts).
 * - Decide calls may carry `expectedHash`: the item's `contentHash` as the person saw it. The host
 *   refuses a decision on a record that changed since with the error code
 *   `RESEARCH_RECORD_CHANGED_CODE`, and records nothing. Without it the host decides as before
 *   (desktop cards and older phones send none).
 * - A host older than a method answers `method_not_found`; callers degrade (`isOldHostError`).
 *
 * Kept small on purpose: new kinds and fields are added, never renamed or removed.
 */

// ---------------------------------------------------------------------------------------------
// RPC names. Each owner registers its own methods; the names and params are fixed here.

/** Workstream C (`rpc/methods/research-inbox.ts`). `list` is a read; `dismiss` is person-only. */
export const RESEARCH_INBOX_METHODS = {
  list: 'researchInbox.list',
  dismiss: 'researchInbox.dismiss'
} as const

/** Workstream B (`rpc/methods/research-workers.ts`). `list` is a read; `start` is person-only. */
export const RESEARCH_WORKERS_METHODS = {
  list: 'researchWorkers.list',
  start: 'researchWorkers.start'
} as const

/** Workstream B (`rpc/methods/research-gpu.ts`). Both are person-only. */
export const RESEARCH_GPU_HELD_METHODS = {
  release: 'researchGpu.release',
  cancelHeld: 'researchGpu.cancelHeld'
} as const

/** `researchRun.watchParked` (`rpc/methods/research-runs.ts`), person-only: what to do with the
 *  wake-ups parked for a closed chat. */
export const RESEARCH_WATCH_PARKED_ACTIONS = ['reopen', 'takeover'] as const
export type ResearchWatchParkedAction = (typeof RESEARCH_WATCH_PARKED_ACTIONS)[number]

// ---------------------------------------------------------------------------------------------
// Decision binding.

/** A record's hash as the host listed it: 32 lowercase hex characters, opaque to clients. */
export const RESEARCH_CONTENT_HASH_PATTERN = /^[0-9a-f]{32}$/
export const researchContentHashSchema = z.string().regex(RESEARCH_CONTENT_HASH_PATTERN)
/** On every decide params schema: optional, so desktop cards and older phones keep working. */
export const researchExpectedHashSchema = researchContentHashSchema.optional()

/** The RPC error code of a decision refused because its record changed after it was listed. */
export const RESEARCH_RECORD_CHANGED_CODE = 'research_record_changed'

// ---------------------------------------------------------------------------------------------
// Inbox items.

export const RESEARCH_INBOX_ITEM_KINDS = [
  /** An agent's pending Run proposal. */
  'proposal',
  /** A pending proposal to send a Run to another server (`proposal.placement`). */
  'placement',
  /** A proposal to register a project mirror (`proposal.mirror`). Never a plain Approve: the
   *  card calls `researchMirror.admit` on the target, `researchMirror.adopt` on this host, then
   *  `researchProposals.decide`, and the host refuses an approval while no mirror is registered.
   *  Also listed when approved with no mirror behind it (approved before hosts refused that); its
   *  card registers the mirror and skips `decide`. */
  'mirror',
  /** A submitted experiment plan. Bound by `ref.revision` (`researchPlans.approve` requires it). */
  'plan',
  /** A memory candidate waiting on the person. */
  'memory',
  /** A research graph's human node, waiting on Approve or Decline. */
  'graph-node',
  /** A graph node stuck for over an hour. Nothing to decide on the card: its worker still runs,
   *  so it is not retried; the card opens the graph or the worker's chat. */
  'graph-stuck',
  /** A claim whose paper value no longer matches its Run (latest claim audit). "Use the Run's
   *  value" is `files.writeIfUnchanged` on the paper, then `researchClaims.refresh`. */
  'claim-mismatch',
  /** Numbers in the paper that no record backs (latest claim scan), one item per file. */
  'claim-unbacked',
  /** A writing skeleton waiting to be confirmed. */
  'skeleton',
  /** A watch whose wake-up could not be delivered to its agent. */
  'watch-failure',
  /** Wake-ups kept for a chat whose tab was closed, one item per chat. `researchRun.watchParked`
   *  reopens that chat and sends them, or (desktop card) moves them and its watches to another. */
  'watch-parked',
  /** A hook notice: an agent repeating a failing step or hitting a blocked one. */
  'escalation',
  /** A SLURM job held behind the GPU budget: `researchGpu.release` or `researchGpu.cancelHeld`. */
  'held-job',
  /** A Run sent through the desktop whose results wait until the desktop reconnects (D6). */
  'remote-run-paused'
] as const
export type ResearchInboxItemKind = (typeof RESEARCH_INBOX_ITEM_KINDS)[number]

const slug = z.string().min(1).max(200)
const nullableText = z.string().max(4096).nullable()

/** What each kind points at, in the ids its deciding method takes. */
export const researchInboxRefSchemas = {
  proposal: z.object({ experiment: slug, proposal: slug }),
  placement: z.object({ experiment: slug, proposal: slug }),
  mirror: z.object({ experiment: slug, proposal: slug, server: slug }),
  plan: z.object({ plan: slug, revision: z.number().int().min(1) }),
  memory: z.object({ memory: slug }),
  'graph-node': z.object({ graph: slug, node: slug }),
  'graph-stuck': z.object({ graph: slug, node: slug, stuckSeconds: z.number().nonnegative() }),
  'claim-mismatch': z.object({
    claim: slug,
    file: nullableText,
    line: z.number().int().nullable()
  }),
  'claim-unbacked': z.object({ file: z.string().min(1).max(4096), count: z.number().int().min(1) }),
  skeleton: z.object({ section: slug }),
  'watch-failure': z.object({ watch: slug, run: nullableText }),
  'watch-parked': z.object({
    /** The closed chat's session id. */
    owner: slug,
    /** Its name as the host recorded it; null while unnamed. */
    chat: z.string().max(200).nullable(),
    /** Distinct jobs and Runs whose results wait. */
    jobs: z.number().int().min(0),
    runs: z.number().int().min(0)
  }),
  escalation: z.object({
    notice: slug,
    rule: nullableText,
    paneKey: nullableText,
    agentSessionId: nullableText
  }),
  'held-job': z.object({
    jobId: slug,
    gpus: z.number().int().min(0),
    server: nullableText,
    /** The project's name as `researchGpu.status` lists the held job (`heldJobs[].project`).
     *  The card's `contentHash` is the hash of `{jobId, gpus, project}`, which a release checks. */
    project: slug.optional()
  }),
  'remote-run-paused': z.object({ run: slug, server: slug })
} as const satisfies Record<ResearchInboxItemKind, z.ZodType>

export type ResearchInboxRef<K extends ResearchInboxItemKind = ResearchInboxItemKind> = z.infer<
  (typeof researchInboxRefSchemas)[K]
>

/**
 * The method that decides an item, called with the item's `ref` ids, the workspace selector
 * `id:<worktreeId>` and `expectedHash: item.contentHash`. Null: nothing to decide here; the card
 * opens the chat (prefilled reply) or only informs, and `researchInbox.dismiss` hides it.
 */
export const RESEARCH_INBOX_DECIDE_METHODS = {
  proposal: 'researchProposals.decide',
  placement: 'researchProposals.decide',
  mirror: 'researchProposals.decide',
  plan: 'researchPlans.approve',
  memory: 'researchMemory.decide',
  'graph-node': 'researchGraph.decide',
  'graph-stuck': null,
  'claim-mismatch': 'researchClaims.refresh',
  'claim-unbacked': null,
  skeleton: 'researchWriting.skeletonConfirm',
  'watch-failure': 'researchRun.watchWake',
  'watch-parked': 'researchRun.watchParked',
  escalation: null,
  'held-job': 'researchGpu.release',
  'remote-run-paused': null
} as const satisfies Record<ResearchInboxItemKind, string | null>

export type ResearchInboxDecideMethod = NonNullable<
  (typeof RESEARCH_INBOX_DECIDE_METHODS)[ResearchInboxItemKind]
>

/** High: a push that must not wait for the digest (graph gates, placements, held jobs). */
export type ResearchAttentionUrgency = 'high' | 'normal'

/**
 * The titles a host builds itself, by phrase, so a client can say them in its own language. A
 * title that is the record's own text (a proposal's, a plan's, a claim's) has no key. `title`
 * always carries the English words, for a client that does not know the key (an older phone, a
 * newer host); new keys are added, never renamed or removed.
 */
export const RESEARCH_INBOX_TITLE_KEYS = [
  /** `{ run }` */
  'watch-failure.run',
  'watch-failure.job',
  'watch-parked',
  /** `{ run, server }` */
  'remote-run-paused',
  /** `{ count, file }` */
  'claim-unbacked',
  /** `{ section }` */
  'skeleton',
  /** `{ jobId }` */
  'held-job',
  'escalation.loop-guard',
  'escalation.loop-repeat',
  'escalation.rule-escalation'
] as const
export type ResearchInboxTitleKey = (typeof RESEARCH_INBOX_TITLE_KEYS)[number]
export type ResearchInboxTitleParams = Record<string, string | number>

/** A title phrase and the values it names, as an item carries them. */
export type ResearchInboxTitleWords = {
  key: ResearchInboxTitleKey
  params?: ResearchInboxTitleParams
}

const itemBase = z.object({
  /** Stable while the record waits: `<kind>:<worktreeId>:<ref ids>`. Push collapse keys on it. */
  id: z.string().min(1).max(600),
  /** The workspace; its selector is `id:<worktreeId>`. */
  worktreeId: z.string().min(1).max(600),
  /** The project's display name, for the card and the push title. */
  projectName: z.string().max(200),
  /** The record's own title (may be agent-written). Shown in the app; never sent in a push. */
  title: z.string().max(400),
  /** When the record started waiting, ISO 8601. */
  at: z.string().max(64),
  contentHash: researchContentHashSchema,
  urgency: z.enum(['high', 'normal']).catch('normal'),
  /** The phrase `title` says, for a client to say in its own language; absent when the title is
   *  the record's own text, and on hosts older than this field. An unknown key reads as absent. */
  titleKey: z.enum(RESEARCH_INBOX_TITLE_KEYS).optional().catch(undefined),
  /** What `titleKey` names (a run, a file, a count). */
  titleParams: z
    .record(z.string().max(40), z.union([z.string().max(400), z.number()]))
    .optional()
    .catch(undefined)
})

function itemSchema<K extends ResearchInboxItemKind>(kind: K) {
  return itemBase.extend({
    kind: z.literal(kind),
    ref: researchInboxRefSchemas[kind],
    decideMethod: z.literal(RESEARCH_INBOX_DECIDE_METHODS[kind])
  })
}

export const researchInboxItemSchema = z.discriminatedUnion('kind', [
  itemSchema('proposal'),
  itemSchema('placement'),
  itemSchema('mirror'),
  itemSchema('plan'),
  itemSchema('memory'),
  itemSchema('graph-node'),
  itemSchema('graph-stuck'),
  itemSchema('claim-mismatch'),
  itemSchema('claim-unbacked'),
  itemSchema('skeleton'),
  itemSchema('watch-failure'),
  itemSchema('watch-parked'),
  itemSchema('escalation'),
  itemSchema('held-job'),
  itemSchema('remote-run-paused')
])
export type ResearchInboxItem = z.infer<typeof researchInboxItemSchema>

/** `researchInbox.list`'s answer. */
export type ResearchInboxList = {
  items: ResearchInboxItem[]
  /** Workspaces whose records could not be read, so a gap never reads as "nothing waiting". */
  unreadable: { worktreeId: string; reason: string }[]
  /** When the host derived the list, ISO 8601. */
  at: string
}

/**
 * Reads a host's answer: items of kinds this build does not know (a newer host) are skipped and
 * counted, so the phone can say "update to see N more" instead of failing the whole list.
 */
export function parseResearchInboxList(answer: unknown): ResearchInboxList & { skipped: number } {
  const shape = z
    .object({
      items: z.array(z.unknown()).catch([]),
      unreadable: z.array(z.object({ worktreeId: z.string(), reason: z.string() })).catch([]),
      at: z.string().catch('')
    })
    .parse(answer)
  const items: ResearchInboxItem[] = []
  let skipped = 0
  for (const raw of shape.items) {
    const parsed = researchInboxItemSchema.safeParse(raw)
    if (parsed.success) {
      items.push(parsed.data)
    } else {
      skipped += 1
    }
  }
  return { items, unreadable: shape.unreadable, at: shape.at, skipped }
}

// ---------------------------------------------------------------------------------------------
// Host events.

/**
 * Something the person should see now, raised by a host service. `dispatchResearchAttention` in
 * src/main/research/attention/research-attention-signals.ts takes it; the attention service
 * derives the inbox again and pushes. Title and body of a push are fixed per kind, never agent
 * text.
 *
 * Kinds with no record of their own live as signals until resolved or dismissed: `escalation`
 * (hook notices), `held-job` (B's GPU dispatcher: raise it when a job is held, and again with
 * `resolved: true` once released or cancelled). Every other kind is derived from records; a
 * signal for one only makes the host look again now.
 */
export type ResearchAttentionSignal = {
  kind: ResearchInboxItemKind
  /** Absolute project root on this host; null when the emitter knows only the workspace. */
  project: string | null
  /** The workspace, when the emitter knows it; the attention service resolves it otherwise. */
  worktreeId: string | null
  ref: ResearchInboxRef
  title: string
  urgency: ResearchAttentionUrgency
  /** The thing no longer needs the person (a held job released): its item leaves the inbox. */
  resolved?: boolean
}

/**
 * The kind a research notification carries through `dispatchPluginNotification`, so the host can
 * push it to paired phones with fixed text. A plugin notification without one is never pushed,
 * because its title and body are free text.
 */
export const RESEARCH_NOTICE_KINDS = ['watch', 'watch-failure', 'graph', 'escalation'] as const
export type ResearchNoticeKind = (typeof RESEARCH_NOTICE_KINDS)[number]
export type ResearchNoticeTag = {
  kind: ResearchNoticeKind
  /** Absolute project root on this host, when known. */
  project: string | null
  /** The workspace, when known. */
  worktreeId: string | null
}

/** How a Run ended; `running` and `unknown` never end a Run. */
export type ResearchRunEndState = Exclude<ResearchRunExecutionState, 'running' | 'unknown'>

/**
 * A Run on this host reached an end state. Published by workstream B's emitter
 * (src/main/research/workers/research-run-end-events.ts, `onResearchRunEnd`), whichever way the
 * end was seen; subscribers (organize, attention, phone push) never poll for it themselves.
 * Delivery is at least once: a subscriber dedupes on `researchRunEndKey(event)`.
 */
export type ResearchRunEndEvent = {
  v: 1
  /** Absolute project root on this host. */
  project: string
  /** The workspace, when known; null for a project no workspace on this host names. */
  worktreeId: string | null
  experiment: string
  /** `<experiment>/<runId>`, the Run reference the CLI and records use. */
  run: string
  state: ResearchRunEndState
  /** The scheduler's last job state when a SLURM job ended it (a TIMEOUT Run is `failed`). */
  jobState: ResearchRunJobState | null
  /** One short line on why, from the scheduler or the manifest; never agent text. */
  reason: string | null
  /** How the end was seen. */
  source: 'manifest' | 'slurm' | 'remote' | 'mirror'
  /** When the Run ended (the manifest's or scheduler's time), ISO 8601. */
  endedAt: string
}

export type ResearchRunEndListener = (event: ResearchRunEndEvent) => void
/** `onResearchRunEnd(listener)` returns its unsubscribe. */
export type ResearchRunEndSubscribe = (listener: ResearchRunEndListener) => () => void

export function researchRunEndKey(event: Pick<ResearchRunEndEvent, 'project' | 'run'>): string {
  return `${event.project}\0${event.run}`
}

// ---------------------------------------------------------------------------------------------
// Host workers (workstream B's ledger, read here so the phone and Background tasks agree).

/** Every kind a host starts; only `RESEARCH_PERSON_WORKER_KINDS` are started by a person. */
export const RESEARCH_WORKER_KINDS = [
  'art-director',
  'implement',
  'loop',
  'sample-judge',
  'rebuttal-reviewers'
] as const
export type ResearchWorkerKind = (typeof RESEARCH_WORKER_KINDS)[number]

/** Phone v1 kinds for `researchWorkers.start`. PDF revision and the Library reader stay desktop. */
export const RESEARCH_PERSON_WORKER_KINDS = [
  'implement',
  'loop',
  'sample-judge',
  'rebuttal-reviewers'
] as const satisfies readonly ResearchWorkerKind[]
export type ResearchPersonWorkerKind = (typeof RESEARCH_PERSON_WORKER_KINDS)[number]

export const RESEARCH_WORKER_STATES = ['starting', 'working', 'idle', 'done', 'failed'] as const
export type ResearchWorkerState = (typeof RESEARCH_WORKER_STATES)[number]

/** One row of `researchWorkers.list`. */
export type ResearchWorkerEntry = {
  id: string
  kind: ResearchWorkerKind
  state: ResearchWorkerState
  worktreeId: string | null
  /** A short human label, e.g. "Art director · fig-teaser". */
  label: string
  startedAt: string
  endedAt: string | null
  /** Who asked: the person (from which client), an agent's request, or the host on its own. */
  startedBy: 'person' | 'agent' | 'host'
  /** The worker's chat, to open it; null until it started. */
  chat: { sessionId: string; provider: string | null } | null
  /** One line on a failure or why it is idle; never agent text. */
  detail: string | null
  /** The chat it works for: the agent that asked for it. Absent from hosts before 1.4.3. */
  parentSessionId?: string | null
  /** What it works on, project-relative: a figure as `<folder>/<slug>`. Absent before 1.4.3. */
  target?: string | null
}
