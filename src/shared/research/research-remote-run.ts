import { z } from 'zod'
import type { ResearchMirrorRequest, ResearchRemoteRoute } from './research-mirror'
import { researchDatasetIdSchema } from './research-remote-hosts'

/**
 * Runs on another server (workstream X, phase 1). An agent on one server sends a Run to another
 * when GPUs are short. The Run record stays in the home project; the desktop carries the code
 * over, launches it, and copies the results back.
 */

/** A launch over either limit needs the person's decision first. */
export const REMOTE_RUN_APPROVAL_GPUS = 1
export const REMOTE_RUN_APPROVAL_SECONDS = 2 * 60 * 60
/** Folder, under a server's `base`, that holds every Run sent there. */
export const REMOTE_RUN_DIRECTORY = '.aster-remote'
/** A bundle of the project's history bigger than this is not carried through the desktop. */
export const REMOTE_RUN_MAX_BUNDLE_BYTES = 128 * 1024 * 1024
/** Less free disk than this on the target refuses the launch. */
export const REMOTE_RUN_MIN_FREE_KIB = 2 * 1024 * 1024
export const REMOTE_RUN_SYNC_INTERVAL_MS = 30_000

/** The `placement` payload of a proposal, and the id the card's schema carries. */
export const RESEARCH_PLACEMENT_SCHEMA = 'aster_placement/v1'

const RUN_ID = /^[a-z0-9][a-z0-9-]{0,63}$/
const EXPERIMENT_SLUG = /^[\p{L}\p{N}][\p{L}\p{N}-]{0,63}$/u

/**
 * SLURM time limits: minutes, minutes:seconds, hours:minutes:seconds, days-hours,
 * days-hours:minutes and days-hours:minutes:seconds. Null when it is none of them.
 */
export function parseTimeLimitSeconds(text: string): number | null {
  const value = text.trim()
  const days = /^(\d+)-(\d{1,2})(?::(\d{1,2}))?(?::(\d{1,2}))?$/.exec(value)
  if (days) {
    return (
      Number(days[1]) * 86_400 +
      Number(days[2]) * 3600 +
      Number(days[3] ?? 0) * 60 +
      Number(days[4] ?? 0)
    )
  }
  const clock = /^(\d+)(?::(\d{1,2}))?(?::(\d{1,2}))?$/.exec(value)
  if (!clock) {
    return null
  }
  if (clock[3] !== undefined) {
    return Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3])
  }
  if (clock[2] !== undefined) {
    return Number(clock[1]) * 60 + Number(clock[2])
  }
  return Number(clock[1]) * 60
}

export type ResearchRemoteApprovalReason = 'gpus' | 'time'

/** Why this launch needs a decision: more than 1 GPU, or longer than 2 hours. */
export function researchRemoteApprovalReasons(input: {
  gpus: number
  timeSeconds: number
}): ResearchRemoteApprovalReason[] {
  return [
    ...(input.gpus > REMOTE_RUN_APPROVAL_GPUS ? (['gpus'] as const) : []),
    ...(input.timeSeconds > REMOTE_RUN_APPROVAL_SECONDS ? (['time'] as const) : [])
  ]
}

/** `3 h`, `45 min`, `1 h 20 min`, `2 d 4 h`. */
export function formatResearchWaitSeconds(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60))
  if (minutes < 60) {
    return `${minutes} min`
  }
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours < 24) {
    return rest === 0 || hours >= 10 ? `${hours} h` : `${hours} h ${rest} min`
  }
  const wholeDays = Math.floor(hours / 24)
  const restHours = hours % 24
  return restHours === 0 ? `${wholeDays} d` : `${wholeDays} d ${restHours} h`
}

/** `<dir>/` on the server a Run is sent to. */
export function remoteRunDirectory(base: string, project: string, runId: string): string {
  return `${base.replace(/\/+$/, '')}/${REMOTE_RUN_DIRECTORY}/${project}/${runId}`
}

/** How a big file left on another server is written in a Run: `ckpt/best.pt@beta`. */
export function remoteArtifactRef(path: string, server: string): string {
  return `${path}@${server}`
}

/** A folder name for the project on the server: letters, digits and `-_.` only. */
export function remoteProjectFolderName(projectPath: string): string {
  const last = projectPath.replace(/\/+$/, '').split('/').pop() ?? ''
  const cleaned = last
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
  return cleaned.slice(0, 64) || 'project'
}

// ---------------------------------------------------------------------------------------------
// The request: what `run exec --on` sends, after the home host's own checks.

const posix = z
  .string()
  .min(1)
  .max(4096)
  .refine((path) => path.startsWith('/') && !/[\0\n\r]/.test(path), 'Use an absolute path')

export const researchRemoteRunRequestSchema = z
  .object({
    /** `--on`: the server's name as the project's hosts.json or the desktop's SSH targets know it. */
    server: z.string().trim().min(1).max(200),
    /** The project root on the home host. */
    project: posix,
    experiment: z.string().regex(EXPERIMENT_SLUG),
    name: z.string().trim().min(1).max(120),
    /** Chosen by the harness, so the dry run and the launch name the same folder. */
    runId: z.string().regex(RUN_ID),
    argv: z.array(z.string().max(8000)).min(1).max(500),
    /** Where the command runs, relative to the repository root; empty for the root itself. */
    cwd: z.string().max(4096),
    gpus: z.number().int().min(0).max(64),
    timeLimit: z.string().trim().min(1).max(40),
    partition: z.string().trim().max(256).optional(),
    cpus: z.number().int().min(1).max(1024).optional(),
    memory: z.string().trim().max(40).optional(),
    /** Dataset ids the command reads; each must be named for the server in hosts.json. */
    data: z.array(researchDatasetIdSchema).max(50),
    commit: z.string().regex(/^[0-9a-f]{7,64}$/i),
    dirty: z.boolean(),
    /** The git repository's root on the home host, and the project's folder inside it. */
    repoRoot: posix,
    projectSubdir: z.string().max(4096),
    /** Options `run exec` takes on the target, already checked: --config, --metric-def, … */
    execArgs: z.array(z.string().max(4000)).max(200)
  })
  .strict()
export type ResearchRemoteRunRequest = z.infer<typeof researchRemoteRunRequestSchema>

export const researchRemoteRunLaunchSchema = researchRemoteRunRequestSchema.extend({
  /** Where the harness left `code.bundle` (and `code.patch`) on the home host. */
  stageDirectory: posix,
  /** The proposal a person approved for this launch, when it needed one. */
  proposal: z.string().max(40).nullable()
})
export type ResearchRemoteRunLaunch = z.infer<typeof researchRemoteRunLaunchSchema>

// ---------------------------------------------------------------------------------------------
// The placement: how the servers compare, and what the desktop found on the target.

export type ResearchPlacementServer = {
  name: string
  targetId: string | null
  /** The server the agent runs on. */
  home: boolean
  /** The server the Run would go to. */
  chosen: boolean
  state: 'ok' | 'unreachable' | 'unsupported'
  message: string | null
  slurm: boolean
  gpusTotal: number | null
  gpusFree: number | null
  pendingJobs: number | null
  pendingGpus: number | null
  /** Earliest start SLURM estimates for the user's own pending jobs. */
  myNextStart: string | null
  /** For this request: 0 when it fits now, else SLURM's estimate; null when unknown. */
  waitSeconds: number | null
  budget: { maxGpus: number; usedGpus: number | null; availableGpus: number | null } | null
  /** `ALPHA 0/8 free, ~3 h wait`. */
  line: string
}

/** `ALPHA 0/8 free, ~3 h wait`, `Beta 4/8 free`, `GAMMA not reachable`. */
export function placementServerLine(
  server: Pick<
    ResearchPlacementServer,
    'name' | 'state' | 'gpusFree' | 'gpusTotal' | 'waitSeconds' | 'slurm'
  >
): string {
  if (server.state === 'unreachable') {
    return `${server.name} not reachable`
  }
  if (server.state === 'unsupported') {
    return `${server.name} not supported`
  }
  const free =
    server.gpusFree === null
      ? 'GPUs unknown'
      : server.gpusTotal === null
        ? `${server.gpusFree} free`
        : `${server.gpusFree}/${server.gpusTotal} free`
  const wait =
    server.waitSeconds !== null && server.waitSeconds > 0
      ? `, ~${formatResearchWaitSeconds(server.waitSeconds)} wait`
      : ''
  return `${server.name} ${free}${wait}`
}

/** `ALPHA 0/8 free, ~3 h wait · Beta 4/8 free`, the comparison a card and the dry run show. */
export function placementComparisonText(
  servers: readonly Pick<ResearchPlacementServer, 'line'>[]
): string {
  return servers.map((server) => server.line).join(' · ')
}

export type ResearchRemoteCheck = {
  id: 'environment' | 'node' | 'git' | 'torch' | 'gpus' | 'disk' | 'data' | 'base'
  ok: boolean
  /** One line the person or agent reads, whether it passed or not. */
  detail: string
}

export type ResearchRemoteDataCheck = { id: string; path: string | null; present: boolean }

export type ResearchRemoteRunPlan = {
  /** The server the Run goes to. */
  server: string
  targetId: string
  base: string
  /** `<base>/.aster-remote/<project>/<run-id>`. */
  runDirectory: string
  /** The project folder inside it, where the harness runs. */
  projectRoot: string
  launcher: 'slurm' | 'detached'
  env: string | null
  approval: {
    needed: boolean
    reasons: ResearchRemoteApprovalReason[]
    limits: { gpus: number; seconds: number }
  }
  /** The home server, the target, and every other server in the project's hosts.json. */
  servers: ResearchPlacementServer[]
  checks: ResearchRemoteCheck[]
  data: ResearchRemoteDataCheck[]
  readAt: string
}

/**
 * `plan` is null when the target could not even be named (no such server, not in hosts.json);
 * otherwise it is whatever was read, with every reason the launch would be refused in `refusals`.
 */
export type ResearchRemoteRunPlanResult = {
  plan: ResearchRemoteRunPlan | null
  /** Why the launch would be refused, in sentences; empty when it can go. */
  refusals: string[]
  /** `relay` when the home orcad answers through a registered mirror; else the desktop did. */
  route?: ResearchRemoteRoute
  /**
   * Set by a home orcad whose relay is on but has no mirror for this server: the card that asks
   * the person to register one, so the next Run goes with the Mac off.
   */
  registration?: ResearchMirrorRequest | null
}

/** `placing`: the Run exists, the desktop has not taken it yet. Then each step a launch goes through. */
export const RESEARCH_REMOTE_PHASES = [
  'placing',
  'shipping',
  'queued',
  'running',
  'ended',
  'failed-to-start'
] as const
export type ResearchRemotePhase = (typeof RESEARCH_REMOTE_PHASES)[number]

/**
 * The answer to a launch that was accepted. The code is carried over and started in the
 * background; the home Run's `remote.phase` says where it is, and a failure there ends the Run, so
 * the watch below wakes the chat for that too.
 */
export type ResearchRemoteRunLaunched = {
  run: string
  server: string
  runDirectory: string
  projectRoot: string
  launcher: 'slurm' | 'detached'
  phase: 'shipping'
  route?: ResearchRemoteRoute
  /** What to run next so this chat is woken when the Run ends. */
  watchCommand: string
}

/** `run cancel` for a Run on another server: the home project and the Run in it. */
export const researchRemoteRunCancelSchema = z
  .object({
    project: posix,
    experiment: z.string().regex(EXPERIMENT_SLUG),
    runId: z.string().regex(RUN_ID)
  })
  .strict()
export type ResearchRemoteRunCancelRequest = z.infer<typeof researchRemoteRunCancelSchema>

export type ResearchRemoteRunCancelled = {
  run: string
  server: string
  route: ResearchRemoteRoute
  /** `cancelling`: the job or process was told to stop; the Run ends when it has. */
  state: 'cancelling' | 'already-ended' | 'not-found'
  how: 'scancel' | 'signal' | null
}

// ---------------------------------------------------------------------------------------------
// The `remote` block of a home Run's run.json.

const text = z.string().trim().min(1).max(4096)

// Why catch: written by the desktop; an older or newer one must not hide the Run.
export const researchRunRemoteSchema = z.object({
  /** The server's name as the person sees it. */
  server: text,
  /** The desktop's id for that SSH target, so a desktop that restarts finds it again. */
  targetId: text.nullable().optional().catch(undefined),
  base: text.optional().catch(undefined),
  /** The Run's folder on the server. */
  runDirectory: text.optional().catch(undefined),
  /** The project folder on the server, where its own run.json is. */
  projectRoot: text.optional().catch(undefined),
  phase: z.enum(RESEARCH_REMOTE_PHASES),
  /** `relay`: the home orcad carried it through a registered mirror; `desktop`: the desktop did. */
  route: z.enum(['relay', 'desktop']).optional().catch(undefined),
  /** The registered mirror a relay Run went through. */
  mirror: text.optional().catch(undefined),
  launcher: z.enum(['slurm', 'detached']).optional().catch(undefined),
  jobId: text.nullable().optional().catch(undefined),
  pid: z.number().int().nullable().optional().catch(undefined),
  commit: text.optional().catch(undefined),
  dirty: z.boolean().optional().catch(undefined),
  gpus: z.number().int().optional().catch(undefined),
  timeLimit: text.optional().catch(undefined),
  /** The proposal a person approved for this placement. */
  proposal: text.nullable().optional().catch(undefined),
  /** Big files left on the server, as `path@server`. */
  artifacts: z.array(text).max(200).optional().catch(undefined),
  syncedAt: z.iso.datetime({ offset: true }).nullable().optional().catch(undefined),
  /** Why the launch failed or the last copy back did not work. */
  error: z.string().max(1000).nullable().optional().catch(undefined)
})
export type ResearchRunRemote = z.infer<typeof researchRunRemoteSchema>

/** A Run's `on <server>` badge text source: the server, while or after it ran there. */
export function researchRunRemoteServer(
  manifest: { remote?: { server: string } | null | undefined } | null | undefined
): string | null {
  return manifest?.remote?.server ?? null
}

// ---------------------------------------------------------------------------------------------
// The placement a proposal carries, so the decision card can show the comparison.

export const researchPlacementServerSchema = z.object({
  name: z.string(),
  home: z.boolean().catch(false),
  chosen: z.boolean().catch(false),
  state: z.enum(['ok', 'unreachable', 'unsupported']).catch('ok'),
  gpusTotal: z.number().nullable().catch(null),
  gpusFree: z.number().nullable().catch(null),
  pendingJobs: z.number().nullable().catch(null),
  waitSeconds: z.number().nullable().catch(null),
  line: z.string().catch('')
})

export const researchPlacementSchema = z.object({
  schema: z.literal(RESEARCH_PLACEMENT_SCHEMA),
  /** Identifies the exact request, so an approval holds only for the same code and command. */
  digest: z.string(),
  server: z.string(),
  home: z.string().nullable().catch(null),
  gpus: z.number().catch(0),
  timeLimit: z.string().catch(''),
  reasons: z.array(z.enum(['gpus', 'time'])).catch([]),
  commit: z.string().catch(''),
  dirty: z.boolean().catch(false),
  /** The Run folder the launch will use on the server. */
  runDirectory: z.string().catch(''),
  servers: z.array(researchPlacementServerSchema).catch([]),
  data: z.array(z.object({ id: z.string(), present: z.boolean().catch(false) })).catch([])
})
export type ResearchPlacement = z.infer<typeof researchPlacementSchema>
