import type { EvidenceBasis, RunStage } from '../research-evidence-stages'
import type { ResearchRunLogState } from './research-run-host'
import type {
  ResearchRunExecutionState,
  ResearchRunJobState,
  ResearchRunManifest
} from './research-run-manifest'
import type { ResearchMetricSeriesSummary } from './research-run-metrics'
import type {
  ResearchSweepCondition,
  ResearchWatchEvent,
  ResearchWatchJobState
} from './research-run-watch'

/** One watch as `orca research watch list` and the Runs page read it. */
export type ResearchRunWatchSummary = {
  id: string
  /** `run` watches a harness Run; `job` a plain SLURM job. */
  kind: 'run' | 'job'
  /** `<experiment>/<run-id>`, or `job <id>` for a job watch. */
  run: string
  /** Set on job watches. */
  job: {
    jobId: string
    name: string | null
    state: ResearchWatchJobState | null
    stdoutPath: string | null
  } | null
  /** SSH target id, or null for this machine. */
  targetId: string | null
  host: string
  /** The Run's project, or a job's WorkDir (empty when SLURM did not say). */
  projectPath: string
  conditions: string[]
  notify: 'self' | 'none'
  /** The agent it wakes, e.g. `terminal term_ab12` or `chat 5f3c…`; null for none. */
  owner: string | null
  /** The owner chat's name as its host recorded it; absent for a terminal, an unnamed chat, and
   *  from older hosts. */
  ownerName?: string | null
  message: string | null
  state: 'active' | 'done' | 'cancelled'
  /** Why Aster cancelled it on its own (`duplicate of w-…`); absent from older hosts. */
  cancelledReason?: string | null
  /** Set on a sweep's members: they report to one wake-up. Absent from older hosts. */
  sweep?: { id: string; until: ResearchSweepCondition[]; size: number } | null
  createdAt: string
  endedAt: string | null
  lastCheckedAt: string | null
  lastError: string | null
  fired: Pick<ResearchWatchEvent, 'condition' | 'implicit' | 'firedAt' | 'evidence' | 'delivery'>[]
}

/** `orca research status`: a cheap read of one Run for an agent deciding what to do next. */
export type ResearchRunAgentStatus = {
  run: {
    name: string
    host: string
    projectPath: string
    dir: string
  }
  /** As run.json records it; agent completion never sets this. */
  execution: {
    state: ResearchRunExecutionState
    observedAt: string
    exitCode: number | null
    source: string | null
  } | null
  job: {
    scheduler: 'slurm' | 'local'
    jobId: string
    state: ResearchRunJobState
    reason: string | null
    exitCode: number | null
    observedAt: string
    /** True when Aster is still polling the scheduler for this job. */
    tracked: boolean
  } | null
  launch: ResearchRunManifest['launch'] | null
  code: { commit: string | null; dirty: boolean | null; capturePhase: string } | null
  metrics: {
    /** Rows in the read window; `partial` when older rows were not read. */
    rows: number
    malformed: number
    partial: boolean
    last: { step: number | null; split: string | null; metrics: Record<string, number> } | null
    series: ResearchMetricSeriesSummary[]
  }
  log: {
    lines: string[]
    truncated: boolean
    /** Absent from older Aster: `missing` and `unreadable` say why there are no lines. */
    state?: ResearchRunLogState
    reason?: string | null
  }
  /**
   * What the Run's records prove (`Run · reported`; plan 4.6-1): never what an agent said. `basis`
   * lists the records; `complete` is false when the claim audit could not be read from here (a Run
   * on another host), so the stage stops at `measured` at most. Absent from older Aster.
   */
  evidence?: {
    stage: RunStage
    label: string
    basis: EvidenceBasis[]
    reason: string | null
    complete: boolean
  } | null
  /** The host that recorded the Run when this host cannot observe it; null when it can. */
  recordedOn?: string | null
  /** Set when the Run was sent to another server: where it is, and what stayed there. */
  remote?: {
    server: string
    phase: string
    runDirectory: string | null
    /** Big files left on the server, as `path@server`. */
    artifacts: string[]
    syncedAt: string | null
    error: string | null
  } | null
  watches: ResearchRunWatchSummary[]
  warnings: string[]
}

export type ResearchRunWatchCreated = {
  /** The watch, or a sweep's first member. */
  watch: ResearchRunWatchSummary
  warnings: string[]
  /** The same chat already watched this for the same conditions: that watch (or sweep) is
   *  answered and nothing new was made. Absent from older hosts. */
  reused?: boolean
  /** Plain watches of the same chat on the sweep's jobs for their end alone, cancelled because
   *  the new sweep wakes it for them. */
  replaced?: string[]
  /** Set when `--job a,b,c` / `--run x,y` made a sweep: its members and what wakes the agent. */
  sweep?: {
    id: string
    until: ResearchSweepCondition[]
    members: ResearchRunWatchSummary[]
  }
}

/** `research watch wake`: how many held events were released to wake their agents. */
export type ResearchRunWatchWoken = { released: number }
