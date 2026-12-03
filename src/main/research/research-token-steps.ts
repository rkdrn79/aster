import {
  RESEARCH_TOKEN_STEP_KINDS,
  type ResearchTokenStepKind
} from '../../shared/research/research-token-usage-api'

/** What came before a call, so the call's cache read can be charged to it. */

/** A step kind's index in RESEARCH_TOKEN_STEP_KINDS, the order buckets store steps in. */
export function stepIndex(kind: ResearchTokenStepKind): number {
  return RESEARCH_TOKEN_STEP_KINDS.indexOf(kind)
}
export const NO_STEP = -1
// Why: parallel tool results arrive before one call; the step that best explains the call wins.
const STEP_PRIORITY: readonly ResearchTokenStepKind[] = [
  'other',
  'search',
  'file-read',
  'command',
  'edit',
  'subagent',
  'job-wait',
  'user-message'
]

/** The step index that explains the next call once `kind` arrives after `current`. */
export function strongerStep(current: number, kind: ResearchTokenStepKind): number {
  return current === NO_STEP ||
    STEP_PRIORITY.indexOf(kind) >= STEP_PRIORITY.indexOf(RESEARCH_TOKEN_STEP_KINDS[current])
    ? stepIndex(kind)
    : current
}

/** A shell command that waits for or checks on a job. */
const JOB_WAIT_COMMAND =
  /\bsleep\s+\d|\bsqueue\b|\bsacct\b|\bsstat\b|\bscontrol\s+show\s+job|\bnvidia-smi\b|(?:^|[;&|]\s*)watch\s|\btail\s+(?:-\w*\s+)*-[fF]\b|(?:^|[;&|]\s*)wait(?:\s+%?\d+)?\s*(?:$|[;&|])|\bresearch\s+status\b|\bruns?\s+(?:status|wait)\b|\bterminal\s+wait\b/
/** A path that names a job's output rather than source: `.log`, `.out`, `.err`, `slurm-*`, `logs/`. */
const JOB_OUTPUT_PATH = /\.(?:log|out|err)\b|\bslurm-[\w.%-]+|\bnohup\b|(?:^|[\s/'"])logs?\//
const LEADING_NOISE =
  /^(?:(?:cd|pushd|source|\.|export|conda\s+activate|module\s+load)\s+[^;&|]*?\s*(?:&&|;)\s*|[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s+|(?:timeout|nice|time|command)\s+(?:-\S+\s+)*(?:\d+[smhd]?\s+)?)/
const READ_HEAD = /^(?:cat|head|tail|less|more|bat|nl|zcat|jq|sed\s+-n|awk)\b/
const SEARCH_HEAD =
  /^(?:grep|egrep|rg|ag|ack|find|fd|ls|tree|locate|du|wc|git\s+(?:grep|ls-files|log|status|diff|show|blame))\b/
const EDIT_HEAD =
  /^(?:sed\s+(?:-\w+\s+)*-i|perl\s+-\w*i|apply_patch|patch\b|tee\b|cat\s*>|cat\s+<<[^\n]*>\s*\S|printf\b[^\n|]*>\s*\S)/

/** The command a shell line runs, without `cd x &&`, env assignments or `timeout 60` in front. */
export function shellCommandHead(command: string): string {
  let rest = command.trim()
  for (let guard = 0; guard < 8; guard += 1) {
    const next = rest.replace(LEADING_NOISE, '')
    if (next === rest) {
      break
    }
    rest = next
  }
  return rest
}

export function classifyShellCommand(command: string): ResearchTokenStepKind {
  if (JOB_WAIT_COMMAND.test(command)) {
    return 'job-wait'
  }
  const head = shellCommandHead(command)
  if (EDIT_HEAD.test(head)) {
    return 'edit'
  }
  if (READ_HEAD.test(head)) {
    // Why: reading a job's log to see how far it got is a check on the job, not reading code.
    return JOB_OUTPUT_PATH.test(head) ? 'job-wait' : 'file-read'
  }
  if (SEARCH_HEAD.test(head)) {
    return /^(?:grep|egrep|rg|ag)\b/.test(head) && JOB_OUTPUT_PATH.test(head)
      ? 'job-wait'
      : 'search'
  }
  return 'command'
}

/** `input[key]` when `input` is an object; parsed JSON is not trusted to have any shape. */
export function field(input: unknown, key: string): unknown {
  return typeof input === 'object' && input !== null ? Reflect.get(input, key) : undefined
}

export function stringField(input: unknown, key: string): string | null {
  const value = field(input, key)
  return typeof value === 'string' ? value : null
}

export function classifyToolUse(name: string, input: unknown): ResearchTokenStepKind {
  switch (name) {
    case 'Bash':
    case 'PowerShell':
      return classifyShellCommand(stringField(input, 'command') ?? '')
    case 'BashOutput':
    case 'TaskOutput':
    case 'AgentOutputTool':
      return 'job-wait'
    case 'Read':
    case 'NotebookRead':
      return 'file-read'
    case 'Grep':
    case 'Glob':
    case 'LS':
      return 'search'
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
    case 'NotebookEdit':
      return 'edit'
    case 'Task':
    case 'Agent':
      return 'subagent'
    default:
      return 'other'
  }
}
