import {
  evaluateResearchJobWatch,
  nextResearchJobLogTail,
  researchWatchJobState
} from '../../shared/research/research-job-watch'
import {
  buildResearchJobCheckCommand,
  buildResearchJobFactsCommand,
  completeLogLines,
  parseResearchJobCheckOutput,
  parseResearchJobFactsOutput,
  researchJobTailLines,
  type ResearchJobCheckRead,
  type ResearchJobFacts
} from '../../shared/research/research-job-watch-slurm'
import type {
  ResearchJobWatch,
  ResearchWatchEvent,
  ResearchWatchRunState
} from '../../shared/research/research-run-watch'
import {
  isTerminalResearchJobState,
  researchExecutionFromJob
} from '../../shared/research/research-slurm-accounting'
import {
  runResearchComputeCommand,
  runResearchLocalShellCommand,
  type ResearchComputeCommandResult
} from './research-compute-transport'

const COMMAND_TIMEOUT_MS = 30_000
const LOCAL_READ_BYTES = 1024 * 1024
const REMOTE_READ_BYTES = 256 * 1024

/** SLURM commands where the job lives: this runtime's host, or an SSH host Aster knows. */
export function runResearchJobShell(
  targetId: string | null,
  command: string
): Promise<ResearchComputeCommandResult> {
  // Why dial: the agent asked to watch a job on that host, which is consent to read it there.
  return targetId === null
    ? runResearchLocalShellCommand(command, COMMAND_TIMEOUT_MS)
    : runResearchComputeCommand(targetId, true, command, COMMAND_TIMEOUT_MS)
}

function failure(result: ResearchComputeCommandResult): string {
  return result.status === 'not-connected'
    ? 'the SSH host is not connected and Aster cannot dial it'
    : result.status === 'error'
      ? result.message
      : ''
}

export type ResearchJobSeed = ResearchJobFacts & { logSize: number | null; logTail: string[] }

/** What the watch starts from: name, paths and state, plus the stdout tail for the wake message. */
export async function readResearchJobSeed(
  targetId: string | null,
  jobId: string
): Promise<ResearchJobSeed> {
  const factsRead = await runResearchJobShell(targetId, buildResearchJobFactsCommand(jobId))
  if (factsRead.status !== 'ok') {
    throw new Error(`Could not ask SLURM about job ${jobId}: ${failure(factsRead)}`)
  }
  const facts = parseResearchJobFactsOutput(jobId, factsRead.stdout)
  if (!facts.stdoutPath) {
    return { ...facts, logSize: null, logTail: [] }
  }
  const tailRead = await runResearchJobShell(
    targetId,
    buildResearchJobCheckCommand(jobId, facts.stdoutPath, 'tail', 0)
  )
  if (tailRead.status !== 'ok') {
    return { ...facts, logSize: null, logTail: [] }
  }
  const read = parseResearchJobCheckOutput(jobId, tailRead.stdout)
  return {
    ...facts,
    job: read.job ?? facts.job,
    logSize: read.logSize,
    logTail: nextResearchJobLogTail([], researchJobTailLines(read.tailText, read.logSize))
  }
}

export type ResearchJobCheckResult =
  | { ok: true; read: ResearchJobCheckRead; maxBytes: number }
  | { ok: false; message: string }

export async function readResearchJobCheck(
  watch: ResearchJobWatch
): Promise<ResearchJobCheckResult> {
  const maxBytes = watch.job.targetId === null ? LOCAL_READ_BYTES : REMOTE_READ_BYTES
  const result = await runResearchJobShell(
    watch.job.targetId,
    buildResearchJobCheckCommand(
      watch.job.jobId,
      watch.job.stdoutPath,
      watch.logCursor.offset,
      maxBytes
    )
  )
  if (result.status !== 'ok') {
    return { ok: false, message: failure(result) }
  }
  return { ok: true, read: parseResearchJobCheckOutput(watch.job.jobId, result.stdout), maxBytes }
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length
}

/** The watch after one check: stdout cursor advanced, conditions evaluated, events appended. */
export function advanceResearchJobWatch(
  watch: ResearchJobWatch,
  read: ResearchJobCheckRead,
  maxBytes: number,
  now: string
): ResearchJobWatch {
  const gone = !read.job && watch.jobState !== null
  const over = gone || (read.job !== null && isTerminalResearchJobState(read.job.state))
  let offset = watch.logCursor.offset
  let lines: string[] = []
  if (read.logSize !== null && read.logSize < offset) {
    // Truncated or replaced: start over from the top next time.
    offset = 0
  } else if (read.logSize !== null) {
    // Why all of it once the job is over: its last line may never get a newline.
    const complete = over
      ? { lines: read.logText.split(/\r?\n/), consumedBytes: byteLength(read.logText) }
      : completeLogLines(read.logText, byteLength(read.logText) >= maxBytes)
    lines = complete.lines.flatMap((line) => line.split('\r').filter((part) => part.trim()))
    offset = Math.min(read.logSize, offset + complete.consumedBytes)
  }
  const observation = {
    now,
    job: read.job,
    accounting: read.accounting,
    newLogLines: lines,
    progressed: read.logSize !== null && read.logSize !== watch.logCursor.size
  }
  const result = evaluateResearchJobWatch(watch, observation)
  const jobState = read.job ? researchWatchJobState(read.job) : watch.jobState
  const runState: ResearchWatchRunState = {
    execution: jobState ? researchExecutionFromJob(jobState.state, jobState.exitCode) : null,
    executionSource: 'slurm',
    job: jobState?.state ?? null,
    jobReason: jobState?.reason ?? null
  }
  const endLines = over ? researchJobTailLines(read.tailText, read.logSize) : []
  const deliverable = watch.notify === 'self' && watch.owner !== null
  const events: ResearchWatchEvent[] = result.firings.map((firing) => ({
    ...firing,
    evidence: firing.evidence.slice(0, 600),
    firedAt: now,
    runState,
    lastMetrics: null,
    notifiedAt: null,
    delivery: {
      state: deliverable ? 'pending' : 'no-owner',
      attempts: 0,
      lastAttemptAt: null,
      deliveredAt: null,
      detail: deliverable ? null : 'no owner agent to wake (desktop notification only)'
    }
  }))
  const fired = [...watch.fired, ...events]
  const firedKeys = new Set(fired.map((event) => event.condition))
  const ended = result.ended || watch.conditions.every((condition) => firedKeys.has(condition))
  return {
    ...watch,
    state: ended ? 'done' : watch.state,
    endedAt: ended ? now : watch.endedAt,
    logCursor: { offset, size: read.logSize, mtimeMs: null },
    lastProgressAt: result.lastProgressAt,
    lastError: null,
    jobState,
    // Why the file's own end once over: output faster than the read limit leaves the cursor behind.
    logTail:
      over && endLines.length
        ? nextResearchJobLogTail([], endLines)
        : nextResearchJobLogTail(watch.logTail, lines),
    fired
  }
}
