import { z } from 'zod'
import { researchDatasetIdSchema, researchHostEnvSchema } from './research-remote-hosts'
import type {
  ResearchPlacementServer,
  ResearchRemoteCheck,
  ResearchRemoteDataCheck
} from './research-remote-run'

/**
 * Runs on another server, phase 2: a registered project mirror. The person approves, once, that
 * project P on server A may send Runs to server B into base folder F. Both orcads keep the
 * registration in their own state, outside any project, and B accepts only "run in this mirror"
 * from A, through the person's own relay. hosts.json is then only a hint for the form.
 */
export const RESEARCH_MIRROR_REQUEST_SCHEMA = 'aster_mirror_request/v1'
export const RESEARCH_MIRROR_ID_PATTERN = /^mir_[A-Za-z0-9_-]{12}$/
/** Methods a mirror peer (orcad A, holding B's mirror credential) may call on B. Nothing else. */
export const RESEARCH_MIRROR_PEER_METHOD_PREFIX = 'researchMirror.peer.'
/** Raw bytes per upload or read call; base64 keeps each frame well under the socket's cap. */
export const RESEARCH_MIRROR_CHUNK_BYTES = 512 * 1024

const posixPath = z
  .string()
  .trim()
  .min(2)
  .max(4096)
  .refine((path) => path.startsWith('/'), 'Use an absolute path (starting with /)')
  .refine((path) => !/[\0\n\r]/.test(path), 'A path cannot contain line breaks')
  .refine((path) => !path.split('/').includes('..'), 'A path cannot contain ..')

const label = z.string().trim().min(1).max(200)
export const researchMirrorIdSchema = z.string().regex(RESEARCH_MIRROR_ID_PATTERN)

/** What the person approves: where, for which project, with which data, and how much. */
export const researchMirrorTermsSchema = z
  .object({
    project: z.object({
      /** The project's folder name, as both servers show it. */
      name: label,
      /** The project root on the home server (A). */
      homePath: posixPath
    }),
    /** The home server (A) and the target (B), by the names the person sees. */
    home: z.object({ label }),
    target: z.object({ label }),
    /** The folder on B that Runs of this project may use; nothing is written outside it. */
    base: posixPath,
    datasets: z.record(researchDatasetIdSchema, posixPath).default({}),
    env: researchHostEnvSchema.default({}),
    /** B refuses a launch over these, whatever the home server's approvals say. Null: no cap. */
    maxGpus: z.number().int().min(0).max(64).nullable().default(null),
    maxHours: z
      .number()
      .int()
      .min(1)
      .max(24 * 30)
      .nullable()
      .default(null)
  })
  .strict()
export type ResearchMirrorTerms = z.infer<typeof researchMirrorTermsSchema>

export const researchMirrorSchema = researchMirrorTermsSchema.extend({
  id: researchMirrorIdSchema,
  createdAt: z.iso.datetime({ offset: true })
})
export type ResearchMirror = z.infer<typeof researchMirrorSchema>

/** How A reaches B: B's relay endpoint, B's pinned E2EE key, and the mirror-only credential. */
export const researchMirrorConnectionSchema = z
  .object({
    endpoint: z.string().min(1).max(4096),
    hostPublicKeyB64: z.string().min(1).max(200),
    deviceToken: z.string().min(1).max(512)
  })
  .strict()
export type ResearchMirrorConnection = z.infer<typeof researchMirrorConnectionSchema>

/** A mirror as either end keeps it; the connection only on A, the peer device only on B. */
export const researchMirrorRecordSchema = z.discriminatedUnion('role', [
  researchMirrorSchema.extend({
    role: z.literal('home'),
    connection: researchMirrorConnectionSchema
  }),
  researchMirrorSchema.extend({
    role: z.literal('target'),
    peerDeviceId: z.string().min(1).max(200)
  })
])
export type ResearchMirrorRecord = z.infer<typeof researchMirrorRecordSchema>

/** What a listing shows: never the credential. */
export type ResearchMirrorListing = ResearchMirror & { role: 'home' | 'target' }

export type ResearchMirrorList = {
  mirrors: ResearchMirrorListing[]
  /** This server's relay host, or null when phone access (the relay) is off here. */
  relayHost: string | null
}

export function researchMirrorListing(record: ResearchMirrorRecord): ResearchMirrorListing {
  const { role, id, createdAt, project, home, target, base, datasets, env, maxGpus, maxHours } =
    record
  return { role, id, createdAt, project, home, target, base, datasets, env, maxGpus, maxHours }
}

// ---------------------------------------------------------------------------------------------
// The registration a proposal carries, so the card can ask the person once.

export const researchMirrorRequestSchema = z.object({
  schema: z.literal(RESEARCH_MIRROR_REQUEST_SCHEMA),
  /** Ties the card to one (project, server) pair, so it is raised once. */
  digest: z.string().regex(/^[0-9a-f]{16,64}$/),
  /** The server the agent named with --on. */
  server: label,
  /** The home server's name, when the home orcad knows it. */
  home: label.nullable().catch(null),
  project: z.object({ name: label, homePath: posixPath }),
  /** From hosts.json, when it names the server: a hint the person edits on the card. */
  base: posixPath.nullable().catch(null),
  datasets: z.record(researchDatasetIdSchema, posixPath).catch({}),
  env: researchHostEnvSchema.catch({}),
  /** `no-desktop`: the Run waits on this; `optional`: the desktop route carried it this time. */
  need: z.enum(['no-desktop', 'optional']).catch('optional')
})
export type ResearchMirrorRequest = z.infer<typeof researchMirrorRequestSchema>

// ---------------------------------------------------------------------------------------------
// Admin calls: the desktop, for the person, on each orcad.

export const researchMirrorAdmitParamsSchema = z
  .object({ id: researchMirrorIdSchema, terms: researchMirrorTermsSchema })
  .strict()
export const researchMirrorAdmitResultSchema = z.object({
  mirror: researchMirrorSchema.extend({ role: z.enum(['home', 'target']) }),
  connection: researchMirrorConnectionSchema
})
export type ResearchMirrorAdmitResult = {
  mirror: ResearchMirrorListing
  connection: ResearchMirrorConnection
}

/** `mirror` may be the listing admit returned (its `role` is the target's, and is dropped). */
export const researchMirrorAdoptParamsSchema = z
  .object({
    mirror: researchMirrorSchema.extend({ role: z.enum(['home', 'target']).optional() }),
    connection: researchMirrorConnectionSchema
  })
  .strict()
export const researchMirrorRevokeParamsSchema = z.object({ id: researchMirrorIdSchema }).strict()
export type ResearchMirrorRevokeResult = { revoked: boolean }

// ---------------------------------------------------------------------------------------------
// Peer calls: A to B, through the relay, with B's mirror credential only.

const RUN_ID = /^[a-z0-9][a-z0-9-]{0,63}$/
const EXPERIMENT_SLUG = /^[\p{L}\p{N}][\p{L}\p{N}-]{0,63}$/u
export const researchMirrorRunIdSchema = z.string().regex(RUN_ID)

/** A path inside the carried repository: relative, no `..`, no leading slash. */
export const researchMirrorRelativePathSchema = z
  .string()
  .max(4096)
  .refine(
    (path) =>
      !path.startsWith('/') &&
      !/[\0\n\r\\]/.test(path) &&
      !path.split('/').some((part) => part === '..'),
    'Use a path inside the repository, without ..'
  )

/** The only `run exec` options a mirror passes on, and only in this shape. */
export const RESEARCH_MIRROR_EXEC_FLAGS = [
  '--config',
  '--metric-def',
  '--dataset-id',
  '--dataset-revision',
  '--split',
  '--evaluator-revision'
] as const

export const researchMirrorPreflightParamsSchema = z
  .object({
    mirrorId: researchMirrorIdSchema,
    gpus: z.number().int().min(0).max(64),
    timeLimit: z.string().trim().min(1).max(40),
    partition: z.string().trim().max(256).optional(),
    data: z.array(researchDatasetIdSchema).max(50)
  })
  .strict()
export type ResearchMirrorPreflightParams = z.infer<typeof researchMirrorPreflightParamsSchema>

export const researchMirrorUploadParamsSchema = z
  .object({
    mirrorId: researchMirrorIdSchema,
    runId: researchMirrorRunIdSchema,
    file: z.enum(['bundle', 'patch']),
    offset: z.number().int().min(0),
    /** Base64 of at most RESEARCH_MIRROR_CHUNK_BYTES raw bytes. */
    data: z.string().max(Math.ceil(RESEARCH_MIRROR_CHUNK_BYTES / 3) * 4 + 8)
  })
  .strict()
export type ResearchMirrorUploadParams = z.infer<typeof researchMirrorUploadParamsSchema>

export const researchMirrorLaunchSpecSchema = z
  .object({
    runId: researchMirrorRunIdSchema,
    experiment: z.string().regex(EXPERIMENT_SLUG),
    name: z.string().trim().min(1).max(120),
    argv: z.array(z.string().max(8000)).min(1).max(500),
    cwd: researchMirrorRelativePathSchema,
    projectSubdir: researchMirrorRelativePathSchema,
    execArgs: z.array(z.string().max(4000)).max(200),
    gpus: z.number().int().min(0).max(64),
    timeLimit: z.string().trim().min(1).max(40),
    partition: z.string().trim().max(256).optional(),
    cpus: z.number().int().min(1).max(1024).optional(),
    memory: z.string().trim().max(40).optional(),
    data: z.array(researchDatasetIdSchema).max(50),
    commit: z.string().regex(/^[0-9a-f]{7,64}$/i),
    dirty: z.boolean()
  })
  .strict()
export type ResearchMirrorLaunchSpec = z.infer<typeof researchMirrorLaunchSpecSchema>

export const researchMirrorLaunchParamsSchema = z
  .object({ mirrorId: researchMirrorIdSchema, spec: researchMirrorLaunchSpecSchema })
  .strict()

export const researchMirrorRunParamsSchema = z
  .object({ mirrorId: researchMirrorIdSchema, runId: researchMirrorRunIdSchema })
  .strict()

export const RESEARCH_MIRROR_READ_FILES = ['metrics', 'log', 'digest', 'summary'] as const
export type ResearchMirrorReadFile = (typeof RESEARCH_MIRROR_READ_FILES)[number]

export const researchMirrorReadParamsSchema = z
  .object({
    mirrorId: researchMirrorIdSchema,
    runId: researchMirrorRunIdSchema,
    file: z.enum(RESEARCH_MIRROR_READ_FILES),
    offset: z.number().int().min(0),
    length: z.number().int().min(0).max(RESEARCH_MIRROR_CHUNK_BYTES)
  })
  .strict()

/** What the target found for a Run before it is sent: room, checks, and every refusal. */
export type ResearchMirrorPreflight = {
  server: string
  launcher: 'slurm' | 'detached'
  /** The target's row of the placement comparison. */
  capacity: ResearchPlacementServer
  checks: ResearchRemoteCheck[]
  data: ResearchRemoteDataCheck[]
  refusals: string[]
}

export type ResearchMirrorLaunched = {
  runDirectory: string
  projectRoot: string
  launcher: 'slurm' | 'detached'
  jobId: string | null
  pid: number | null
}

/** One pass of what A needs from B about a Run, read on B in one call. */
export type ResearchMirrorRunStatus = {
  /** The Run's own run.json on B, as text; null before the harness has written it. */
  manifest: string | null
  job: {
    state: string
    rawState: string
    reason: string | null
    exitCode: number | null
  } | null
  /** Whether the launcher (SLURM job or detached process) is still there; null when unknown. */
  alive: boolean | null
  digestReady: boolean
  summaryReady: boolean
  /** The last lines of the launch log, for a Run that never started. */
  launchLogTail: string
  /** Absolute paths of the Run's artifacts on B, once it has ended. */
  artifacts: string[] | null
}

export type ResearchMirrorRead = { size: number | null; data: string }

export type ResearchMirrorCancelResult = {
  state: 'cancelling' | 'already-ended' | 'not-found'
  how: 'scancel' | 'signal' | null
}

/** The route a Run on another server went by, as its `remote.route` says. */
export type ResearchRemoteRoute = 'relay' | 'desktop'
