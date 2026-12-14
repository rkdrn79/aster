// The idea of Hermes Agent `tools/process_registry_wait_policy.py` (MIT, copyright (c) 2025 Nous
// Research; notice in THIRD_PARTY_NOTICES.md): after the second wait or poll of a process that
// has shown nothing new, stop the polling and point at the way that costs no turn. Hermes
// switches on a completion message; here the agent is handed the exact `research wait` or
// `research watch` command, and nothing is started on its behalf.
import { toolInput, bashCommand } from '../tool-targets'
import type { AgentHookHandler, HookInput, WatchRecord } from '../hook-types'
import { fingerprint, resultText } from './call-signature'
import { statusPollOf, type StatusPoll } from './status-poll'

/** Second identical status result: the first sets the baseline, as the spawn does in Hermes. */
export const NUDGE_AT = 2
/** If the agent polled on anyway, the same note once more at this count; then it is left alone. */
export const NUDGE_AGAIN_AT = 4
/** The comment that lets one status check through the poll guard; it asks for no nudge either. */
const POLL_ESCAPE = '# aster: allow-wait'
const WATCH_WINDOW_MS = 2 * 60 * 60 * 1000
const MAX_WATCHES = 40

/** A SLURM job that has left the queue, or a Run that ended: nothing is left to wait for. */
const JOB_ENDED =
  /\b(?:COMPLETED|FAILED|CANCELLED|CANCELED|TIMEOUT|OUT_OF_MEMORY|NODE_FAIL|BOOT_FAIL|DEADLINE|PREEMPTED)\b|Invalid job id|slurm_load_jobs error/
const RUN_ENDED =
  /Run execution: (?:succeeded|failed|cancelled)|"state"\s*:\s*"(?:succeeded|failed|cancelled)"/

/** The result without what changes on its own: timestamps and elapsed-time columns. */
export function normalizeStatus(text: string): string {
  return text
    .replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/g, '<t>')
    .replace(/\b\d+-\d{1,2}:\d{2}:\d{2}\b/g, '<t>')
    .replace(/\b\d{1,3}:\d{2}(?::\d{2})?(?:\.\d+)?\b/g, '<t>')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

function hasEnded(poll: StatusPoll, text: string): boolean {
  if (poll.key.startsWith('job:') && poll.job) {
    const first = poll.job.split(',')[0].split('_')[0]
    return JOB_ENDED.test(text) || !text.includes(first)
  }
  return poll.key.startsWith('run:') && RUN_ENDED.test(text)
}

function nudgeText(poll: StatusPoll, count: number): string | undefined {
  if (!poll.job && !poll.run) {
    return undefined
  }
  const target = poll.job ? `--job ${poll.job}` : `--run ${poll.run}`
  const server = poll.server ? ` --server ${poll.server}` : ''
  const hostNote =
    poll.job && !poll.server ? ' (add --server <name> for a job on another host)' : ''
  const what = poll.job ? `Job ${poll.job}` : `Run ${poll.run}`
  return `Aster: ${what} has shown the same status ${count} checks in a row, so another check tells you nothing. Do not check it again or sleep. If it should end within about 25 minutes, run \`aster research wait ${target}${server}\` with run_in_background: true${hostNote}; Claude wakes you once when it ends. For a longer or unknown wait, or when the person should be told, create \`aster research watch ${target}${server} --on exit\`. Then end your turn.`
}

function prune(watches: Record<string, WatchRecord>): void {
  const keys = Object.keys(watches)
  if (keys.length <= MAX_WATCHES) {
    return
  }
  keys
    .sort((a, b) => watches[a].at - watches[b].at)
    .slice(0, keys.length - MAX_WATCHES)
    .forEach((key) => delete watches[key])
}

function runsInBackground(input: HookInput): boolean {
  return toolInput(input).run_in_background === true
}

/**
 * PostToolUse: the same job, Run or log status read back unchanged. At the second identical
 * result the agent is told to stop and given the exact wait command. It reads the person's "Block
 * job polling" setting too: with that off, agents may poll as they like. No state beyond the
 * session's own hook memory, and nothing is started.
 */
export const autoWatchHandler: AgentHookHandler = {
  id: 'auto-watch',
  family: 'loop',
  events: ['PostToolUse'],
  run(input, ctx) {
    const command = bashCommand(input)
    if (
      command === undefined ||
      ctx.env.ASTER_POLL_GUARD === '0' ||
      command.includes(POLL_ESCAPE) ||
      runsInBackground(input)
    ) {
      return undefined
    }
    const poll = statusPollOf(command)
    if (!poll) {
      return undefined
    }
    const watches = (ctx.session.watches ??= {})
    const text = normalizeStatus(resultText(input))
    if (hasEnded(poll, text)) {
      delete watches[poll.key]
      return undefined
    }
    const now = ctx.now()
    const hash = fingerprint(text)
    const previous = watches[poll.key]
    const record: WatchRecord =
      previous && previous.hash === hash && now - previous.at < WATCH_WINDOW_MS
        ? { ...previous, count: previous.count + 1, at: now }
        : { hash, count: 1, at: now }
    watches[poll.key] = record
    prune(watches)
    if (record.count !== NUDGE_AT && record.count !== NUDGE_AGAIN_AT) {
      return undefined
    }
    const additionalContext = nudgeText(poll, record.count)
    return additionalContext ? { additionalContext } : undefined
  }
}
