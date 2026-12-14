import type { AgentHookContext, LaunchRecord, SessionState } from '../hook-types'

/** The rule whose patterns say what counts as a launch outside `run exec`. */
export const LAUNCH_RULE_ID = 'launch-outside-run-exec'
const MAX_LAUNCHES = 20
const MAX_COMMAND_CHARS = 240
const SHOWN_LAUNCHES = 3

// A harness call that registers a Run: `run exec` (the Run is recorded when it starts) or `new-run`.
// Command position only, so `echo "run exec"` or `grep new-run` do not count.
const AT_COMMAND =
  '(?:^|[;&|(\\n])[ \\t]*(?:(?:[A-Za-z_][A-Za-z0-9_]*=[^\\s;&|]*|nohup|time|exec|env|setsid|sudo|do|then|else)[ \\t]+)*'
const HARNESS = `(?:node[ \\t]+(?:"[^"]*"|'[^']*'|[^\\s;&|]+)[ \\t]+|(?:[^\\s;&|]*/)?aster[ \\t]+research[ \\t]+)`
const REGISTERS_RUN = new RegExp(`${AT_COMMAND}${HARNESS}(?:run[ \\t]+exec|new-run)(?![\\w-])`, 'g')
const HELP_FLAG = /(?:^|[ \t])(?:--help|-h)(?=[\s;&|)]|$)/

/** How many Runs a Bash command registers; a help request registers none. */
export function countRegisteredRuns(command: string): number {
  return HELP_FLAG.test(command) ? 0 : (command.match(REGISTERS_RUN)?.length ?? 0)
}

/** A launch record for a command the session ran, trimmed for the session file. */
export function launchRecord(command: string, at: number): LaunchRecord {
  return {
    at: new Date(at).toISOString(),
    command:
      command.length > MAX_COMMAND_CHARS ? `${command.slice(0, MAX_COMMAND_CHARS)}…` : command
  }
}

export function addLaunch(session: SessionState, launch: LaunchRecord): void {
  const launches = (session.launches ??= [])
  launches.push(launch)
  if (launches.length > MAX_LAUNCHES) {
    // The oldest launch is the first a registered Run accounts for; dropping it keeps the count honest.
    session.registeredRuns = Math.max(0, (session.registeredRuns ?? 0) - 1)
    session.flaggedLaunches = Math.max(0, (session.flaggedLaunches ?? 0) - 1)
    launches.shift()
  }
}

/**
 * Launches that no Run registered: each registered Run accounts for one launch, the oldest first
 * (the same reading as `unregisteredLaunches` in src/research-harness/research-agent-rules.mjs).
 */
export function unregisteredLaunches(
  launches: readonly LaunchRecord[],
  registeredRuns: number
): LaunchRecord[] {
  const ordered = [...launches].sort((left, right) => Date.parse(left.at) - Date.parse(right.at))
  return ordered.slice(Math.min(registeredRuns, ordered.length))
}

export type CheckHit = {
  /** What the rule's message is followed by: the evidence the agent can act on. */
  detail: string
  /** Called once the agent has been told, so the same set is not reported again. */
  commit(): void
}

/**
 * `unregistered-run`: the session launched training or evaluation outside `run exec` and fewer Runs
 * were registered than launches. It reports once per set of launches: after the Stop hook blocked,
 * only a launch made since then makes it fire again.
 */
export function unregisteredRunCheck(ctx: AgentHookContext): CheckHit | null {
  const { session } = ctx
  const launches = session.launches ?? []
  const open = unregisteredLaunches(launches, session.registeredRuns ?? 0)
  if (open.length === 0 || launches.length <= (session.flaggedLaunches ?? 0)) {
    return null
  }
  const shown = open.slice(0, SHOWN_LAUNCHES).map((launch) => `\`${launch.command}\``)
  const more = open.length > shown.length ? ` and ${open.length - shown.length} more` : ''
  return {
    detail: `Launched without a Run (${open.length}): ${shown.join('; ')}${more}.`,
    commit() {
      session.flaggedLaunches = launches.length
    }
  }
}
