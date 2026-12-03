import { quotePosixShell } from '../shell-argument-quoting'
import type { ResearchWatchJobState } from './research-run-watch'
import {
  buildSlurmJobTrackingCommand,
  isTerminalResearchJobState,
  parseSlurmJobTrackingOutput,
  type ResearchSlurmJobObservation
} from './research-slurm-accounting'

// What a `research watch --job` reads from SLURM and the job's stdout, and the commands that read it.

/** A job or one array task; a pending range or het component is not one job to wait for. */
const WATCHABLE_JOB_ID = /^\d+(?:_\d+)?$/
const LOG_MARK = '@@aster-job-log'
const FACTS_MARK = '@@aster-job-facts'
const TAIL_MARK = '@@aster-job-tail'
/** The end of stdout every check also reads: an ended job's last lines, however far behind. */
export const RESEARCH_JOB_TAIL_BYTES = 4096

export function normalizeResearchWatchJobId(text: string): string {
  const jobId = text.trim()
  if (!WATCHABLE_JOB_ID.test(jobId)) {
    throw new Error(
      `--job takes a SLURM job id like 12345 or an array task like 12345_7, not "${text}".`
    )
  }
  return jobId
}

/** `scontrol show job -o`: one line of `Key=Value` pairs; a value may hold spaces (JobName). */
export function parseScontrolShowJob(stdout: string): Map<string, string> | null {
  const line = stdout.split(/\r?\n/).find((entry) => /(?:^|\s)JobId=\d/.test(entry))
  if (!line) {
    return null
  }
  const fields = new Map<string, string>()
  for (const part of line.trim().split(/\s+(?=[A-Za-z][A-Za-z0-9:/_]*=)/)) {
    const equals = part.indexOf('=')
    if (equals > 0) {
      fields.set(part.slice(0, equals), part.slice(equals + 1).trim())
    }
  }
  return fields
}

/** sbatch filename patterns as `scontrol` may still print them; an unknown one stays as is. */
export function expandSlurmFilenamePattern(
  pattern: string,
  facts: {
    /** The job's own id; an array task has one of its own besides `<array>_<task>`. */
    jobId: string
    arrayJobId: string | null
    arrayTaskId: string | null
    name: string | null
    user: string | null
  }
): string {
  return pattern.replace(/%(\d*)([%AajxuJ])/g, (whole, width: string, code: string) => {
    const pad = (value: string): string => (width ? value.padStart(Number(width), '0') : value)
    switch (code) {
      case '%':
        return '%'
      case 'j':
      case 'J':
        return pad(facts.jobId)
      case 'A':
        return pad(facts.arrayJobId ?? facts.jobId)
      case 'a':
        return facts.arrayTaskId === null ? whole : pad(facts.arrayTaskId)
      case 'x':
        return facts.name ?? whole
      case 'u':
        return facts.user ?? whole
      default:
        return whole
    }
  })
}

export type ResearchJobFacts = {
  name: string | null
  stdoutPath: string | null
  workDir: string | null
  job: ResearchSlurmJobObservation | null
  accounting: boolean
}

/** One read when the watch is created: scontrol for paths, then the usual sacct/squeue read. */
export function buildResearchJobFactsCommand(jobId: string): string {
  const id = quotePosixShell(normalizeResearchWatchJobId(jobId))
  return [
    `scontrol show job -o ${id} 2>/dev/null || true`,
    `printf '%s\\n' '${FACTS_MARK}'`,
    `id -un 2>/dev/null || true`,
    `printf '%s\\n' '${FACTS_MARK}'`,
    buildSlurmJobTrackingCommand([jobId])
  ].join('; ')
}

function present(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  return trimmed && trimmed !== '(null)' && trimmed !== 'N/A' ? trimmed : null
}

export function parseResearchJobFactsOutput(jobId: string, stdout: string): ResearchJobFacts {
  const [scontrolText = '', userText = '', trackingText = ''] = stdout.split(
    new RegExp(`^${FACTS_MARK}\\r?$`, 'm')
  )
  const tracking = parseSlurmJobTrackingOutput(trackingText)
  const fields = parseScontrolShowJob(scontrolText)
  const name = present(fields?.get('JobName'))
  const user =
    present(userText.trim().split(/\s+/)[0]) ?? present(fields?.get('UserId')?.split('(')[0])
  const stdoutPattern = present(fields?.get('StdOut'))
  const workDir = present(fields?.get('WorkDir'))
  const [arrayJobId, arrayTaskId] = jobId.split('_')
  let stdoutPath = stdoutPattern
    ? expandSlurmFilenamePattern(stdoutPattern, {
        jobId: present(fields?.get('JobId')) ?? jobId,
        arrayJobId: present(fields?.get('ArrayJobId')) ?? (arrayTaskId ? arrayJobId : null),
        arrayTaskId: present(fields?.get('ArrayTaskId')) ?? arrayTaskId ?? null,
        name,
        user
      })
    : null
  if (stdoutPath && !stdoutPath.startsWith('/') && workDir) {
    stdoutPath = `${workDir.replace(/\/$/, '')}/${stdoutPath}`
  }
  return {
    name,
    stdoutPath: stdoutPath && !stdoutPath.includes('%') ? stdoutPath : null,
    workDir,
    job: slurmJobOrArray(tracking.jobs, jobId) ?? jobFromScontrol(jobId, fields),
    accounting: tracking.accounting
  }
}

function jobFromScontrol(
  jobId: string,
  fields: Map<string, string> | null
): ResearchSlurmJobObservation | null {
  const raw = present(fields?.get('JobState'))
  if (!fields || !raw) {
    return null
  }
  const tracking = parseSlurmJobTrackingOutput(
    `@@aster-squeue\n${jobId}|${raw}|${fields.get('Reason') ?? ''}`
  )
  return tracking.jobs.get(jobId) ?? null
}

const STATE_RANK: ResearchWatchJobState['state'][] = [
  'running',
  'pending',
  'unknown',
  'out_of_memory',
  'node_fail',
  'timeout',
  'failed',
  'cancelled',
  'preempted',
  'completed'
]

/**
 * The job itself, or for an array's first id the whole array: still going while any task is,
 * otherwise its worst ending.
 */
export function slurmJobOrArray(
  jobs: ReadonlyMap<string, ResearchSlurmJobObservation>,
  jobId: string
): ResearchSlurmJobObservation | null {
  const own = jobs.get(jobId)
  if (own || jobId.includes('_')) {
    return own ?? null
  }
  const tasks = [...jobs.values()].filter((job) => job.jobId.startsWith(`${jobId}_`))
  if (!tasks.length) {
    return null
  }
  const worst = [...tasks].sort(
    (a, b) => STATE_RANK.indexOf(a.state) - STATE_RANK.indexOf(b.state)
  )[0]
  const ended = tasks.every((task) => isTerminalResearchJobState(task.state))
  return {
    ...worst,
    jobId,
    rawState: `${worst.rawState} (${tasks.length} array tasks${ended ? '' : ', some still going'})`,
    exitCode: tasks.find((task) => task.exitCode)?.exitCode ?? worst.exitCode
  }
}

/** One check: job state first, then stdout from the cursor, so an ended job's last lines are in. */
export function buildResearchJobCheckCommand(
  jobId: string,
  stdoutPath: string | null,
  from: number | 'tail',
  maxBytes: number
): string {
  const parts = [buildSlurmJobTrackingCommand([normalizeResearchWatchJobId(jobId)])]
  parts.push(`printf '%s\\n' '${LOG_MARK}'`)
  if (stdoutPath) {
    const file = quotePosixShell(stdoutPath)
    const tail = `printf '\\n%s\\n' '${TAIL_MARK}'; tail -c ${RESEARCH_JOB_TAIL_BYTES} ${file}`
    const read =
      from === 'tail'
        ? tail
        : `tail -c +${Math.max(0, Math.floor(from)) + 1} ${file} | head -c ${Math.max(0, Math.floor(maxBytes))}; ${tail}`
    parts.push(
      `if [ -r ${file} ]; then wc -c < ${file} | tr -d ' '; ${read}; else printf 'missing\\n'; fi`
    )
  }
  return parts.join('; ')
}

export type ResearchJobCheckRead = {
  job: ResearchSlurmJobObservation | null
  accounting: boolean
  /** Bytes in the stdout file now; null when it is missing, unreadable or unknown. */
  logSize: number | null
  /** New output from the cursor on, up to the read limit. */
  logText: string
  /** The last few KB of the file, whatever the cursor. */
  tailText: string
}

export function parseResearchJobCheckOutput(jobId: string, stdout: string): ResearchJobCheckRead {
  const mark = stdout.search(new RegExp(`^${LOG_MARK}\\r?$`, 'm'))
  const trackingText = mark === -1 ? stdout : stdout.slice(0, mark)
  const tracking = parseSlurmJobTrackingOutput(trackingText)
  const rest = mark === -1 ? '' : stdout.slice(mark + LOG_MARK.length).replace(/^\r?\n/, '')
  const newline = rest.indexOf('\n')
  const first = (newline === -1 ? rest : rest.slice(0, newline)).trim()
  const size = /^\d+$/.test(first) ? Number(first) : null
  const body = size === null || newline === -1 ? '' : rest.slice(newline + 1)
  const tailAt = body.lastIndexOf(`\n${TAIL_MARK}\n`)
  return {
    job: slurmJobOrArray(tracking.jobs, jobId),
    accounting: tracking.accounting,
    logSize: size,
    logText: tailAt === -1 ? body : body.slice(0, tailAt),
    tailText: tailAt === -1 ? '' : body.slice(tailAt + TAIL_MARK.length + 2)
  }
}

/** The last whole lines of a tail read; its first line is cut unless the file is that short. */
export function researchJobTailLines(tailText: string, fileSize: number | null): string[] {
  const lines = tailText.split(/\r?\n|\r/).filter((line) => line.trim())
  return fileSize !== null && fileSize <= RESEARCH_JOB_TAIL_BYTES ? lines : lines.slice(1)
}

/** Complete lines of a chunk and how many bytes they span; a trailing partial line waits. */
export function completeLogLines(
  text: string,
  chunkWasFull: boolean
): { lines: string[]; consumedBytes: number } {
  const end = text.lastIndexOf('\n')
  // Why: a full chunk with no newline is one giant line; skip it instead of stalling on it.
  const consumed = end === -1 ? (chunkWasFull ? text : '') : text.slice(0, end + 1)
  return {
    lines: consumed.split(/\r?\n/).filter((line) => line.trim().length > 0),
    consumedBytes: new TextEncoder().encode(consumed).length
  }
}
