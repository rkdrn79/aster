import { z } from 'zod'
import {
  RESEARCH_WATCH_PARKED_ACTIONS,
  researchExpectedHashSchema
} from '../research/research-inbox'
import { OptionalBoolean, OptionalString, requiredString } from './rpc-param-primitives'

/** How a CLI caller names one Run: `<experiment>/<run-id>` inside a project on a host. */
const runTarget = {
  run: requiredString('Missing --run <experiment>/<run-id>'),
  /** Project root containing .aster/ (or research/ before ADR-004); on the SSH host when `server` is set. */
  project: OptionalString,
  /** SSH host label, ssh-config alias or target id; absent for this machine. */
  server: OptionalString,
  /** The caller's working directory; the nearest project catalog above it is the default project. */
  cwd: OptionalString
}

export const ResearchRunStatusParams = z.object(runTarget)

export const ResearchRunWatchParams = z.object({
  ...runTarget,
  /** Exactly one of `run` and `job`. */
  run: OptionalString,
  /** A plain SLURM job id instead of a Run; `server` names its host, absent for this one. */
  job: OptionalString,
  on: z.array(z.string().min(1).max(400)).min(1, 'Missing --on <condition>').max(12),
  notify: z.enum(['self', 'none']).optional(),
  message: z.string().max(1000).optional(),
  /** Who to wake, from the calling terminal's environment; the host re-resolves it on delivery. */
  owner: z
    .object({
      terminalHandle: OptionalString,
      paneKey: OptionalString,
      agentSessionId: OptionalString
    })
    .optional()
})

export const ResearchRunWatchListParams = z.object({
  run: OptionalString,
  /** Only watches on this SLURM job id. */
  job: OptionalString,
  /** Include finished and cancelled watches from the last week. */
  all: OptionalBoolean,
  /** Only watches that wake this chat (its session id); older hosts ignore it. */
  owner: OptionalString
})

/** The person's answer to wake-ups parked for a closed chat (inbox kind `watch-parked`). */
export const ResearchRunWatchParkedParams = z.object({
  /** The project, as `id:<worktreeId>`: only its watches move or go. */
  worktree: z.string().min(1).max(4096),
  /** The closed chat's session id (`ref.owner`). */
  owner: requiredString('Missing the closed chat'),
  /** `reopen` puts that chat back and sends there; `takeover` moves everything to `to`. */
  action: z.enum(RESEARCH_WATCH_PARKED_ACTIONS),
  /** The chat that takes over (`takeover` only). */
  to: OptionalString,
  /** The closed chat's name as the person knows it (their rename), for the line that tells the
   *  chat taking over where the results came from. Absent: the host's own record of the name. */
  ownerName: OptionalString,
  /** The item's hash as the person saw it; a changed item is refused. */
  expectedHash: researchExpectedHashSchema
})

export const ResearchRunWatchWakeParams = z.object({
  /** A watch id, or a sweep id (`s-…`) for all its members. */
  id: OptionalString,
  /** Every held event of every watch. */
  all: OptionalBoolean
})

export const ResearchRunWatchCancelParams = z.object({
  id: requiredString('Missing watch id')
})

/** One cheap read of every item `research wait` is blocked on; the CLI loop calls it. */
export const ResearchRunWaitPollParams = z.object({
  /** SLURM job ids (or array tasks); `server` names their host. Exactly one of `jobs` and `runs`. */
  jobs: z.array(z.string().min(1).max(64)).max(100).optional(),
  /** `<experiment>/<run-id>` names, resolved as `research status` resolves them. */
  runs: z.array(z.string().min(1).max(200)).max(100).optional(),
  project: OptionalString,
  server: OptionalString,
  cwd: OptionalString
})
