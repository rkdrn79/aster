import { readString, type HookInput } from '../hook-types'
import { bashCommand, shellWords, toolName } from '../tool-targets'

/** A Bash command that reads a job's or Run's state: what the auto-watch nudge counts. */
export type StatusPoll = {
  /** `job:<ids>:<program>`, `run:<experiment>/<run>` or `log:<path>`: one key per way of reading it. */
  key: string
  /** SLURM job id(s) a `research wait --job` can take. */
  job?: string
  /** `<experiment>/<run-id>` a `research wait --run` can take. */
  run?: string
  /** `--server <name>` the agent already passed, so the wait names the same host. */
  server?: string
}

const JOB_IDS = /^\d+(?:_\d+)?(?:,\d+(?:_\d+)?)*$/
const RUN_REF = /^[\w.-]+\/[\w.-]+$/
const WRAPPERS = new Set([
  'nohup',
  'time',
  'exec',
  'command',
  'builtin',
  'sudo',
  'env',
  'nice',
  'stdbuf',
  'do',
  'then',
  'else'
])
const TASK_OUTPUT_TOOLS = new Set([
  'BashOutput',
  'TaskOutput',
  'AgentOutput',
  'AgentOutputTool',
  'BashOutputTool'
])

function segmentsOf(command: string): string[] {
  return command
    .replace(/\$\(|`|&&|\|\||[;|&(){}\n]/g, '\n')
    .split('\n')
    .map((segment) => segment.trim())
    .filter(Boolean)
}

/** The command's words after wrappers (`timeout`, `sudo`, `ssh host`, env assignments). */
function commandWords(segment: string): string[] {
  const words = shellWords(segment) ?? []
  let index = 0
  while (index < words.length) {
    const word = words[index]
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word) || WRAPPERS.has(word)) {
      index += 1
    } else if (word === 'timeout') {
      index += 1
      while (words[index]?.startsWith('-')) {
        index += words[index] === '-s' || words[index] === '-k' ? 2 : 1
      }
      index += 1
    } else if (word === 'ssh') {
      index += 1
      while (index < words.length && words[index].startsWith('-')) {
        index += /^-[opiJlFEbcDLRWS]$/.test(words[index]) ? 2 : 1
      }
      return commandWords(words.slice(index + 1).join(' '))
    } else {
      break
    }
  }
  return words.slice(index)
}

function basename(word: string): string {
  return word.slice(word.lastIndexOf('/') + 1)
}

function jobIdOf(words: readonly string[]): string | undefined {
  for (let index = 0; index < words.length; index++) {
    const word = words[index]
    const next = words[index + 1] ?? ''
    if (['-j', '--jobs', '--job', 'job', 'jobs'].includes(word) && JOB_IDS.test(next)) {
      return next
    }
    const joined = /^(?:-j|--jobs?=)(\S+)$/.exec(word)?.[1]
    if (joined && JOB_IDS.test(joined)) {
      return joined
    }
  }
  return undefined
}

function flagValue(words: readonly string[], flag: string): string | undefined {
  const at = words.indexOf(flag)
  if (at !== -1 && words[at + 1] && !words[at + 1].startsWith('-')) {
    return words[at + 1]
  }
  return words.find((word) => word.startsWith(`${flag}=`))?.slice(flag.length + 1)
}

const LOG_FILE = /(?:\.log|\.out|\.err)(?:\.\d+)?$|(?:^|\/)logs?\/|slurm-/

function tailPoll(words: readonly string[]): StatusPoll | null {
  const files: string[] = []
  for (let index = 1; index < words.length; index++) {
    const word = words[index]
    if (word === '-n' || word === '-c') {
      index += 1
    } else if (/^--follow|^-[A-Za-z]*[fF]/.test(word) && !/^-[nc]\d/.test(word)) {
      return null
    } else if (!word.startsWith('-') && !/^\+?\d+$/.test(word)) {
      files.push(word)
    }
  }
  if (files.length !== 1 || !LOG_FILE.test(files[0])) {
    return null
  }
  const file = files[0]
  const run = /experiments\/([^/]+)\/runs\/([^/]+)\//.exec(file)
  const job = /slurm-(\d+(?:_\d+)?)\.(?:out|err)$/.exec(file)?.[1]
  return {
    key: `log:${file}`,
    ...(run ? { run: `${run[1]}/${run[2]}` } : {}),
    ...(job && !run ? { job } : {})
  }
}

function pollOfSegment(segment: string): StatusPoll | null {
  const words = commandWords(segment)
  const program = basename(words[0] ?? '')
  if (program === 'squeue' || program === 'sacct') {
    const job = jobIdOf(words)
    return job ? { key: `job:${job}:${program}`, job } : null
  }
  if (program === 'scontrol') {
    const show = words.indexOf('show')
    const job = show !== -1 && /^jobs?$/.test(words[show + 1] ?? '') ? jobIdOf(words) : undefined
    return job ? { key: `job:${job}:scontrol`, job } : null
  }
  if (program === 'tail') {
    return tailPoll(words)
  }
  const server = flagValue(words, '--server')
  const status =
    program === 'aster' || program === 'orca'
      ? words[1] === 'research' && words[2] === 'status'
      : program === 'node' && words[2] === 'run' && words[3] === 'show'
  if (status) {
    const run = program === 'node' ? words[4] : flagValue(words, '--run')
    return run && RUN_REF.test(run)
      ? { key: `run:${run}`, run, ...(server ? { server } : {}) }
      : null
  }
  return null
}

/** The first status read in a Bash command (`squeue -j`, `research status --run`, `tail` of a log). */
export function statusPollOf(command: string): StatusPoll | null {
  for (const segment of segmentsOf(command)) {
    const poll = pollOfSegment(segment)
    if (poll) {
      return poll
    }
  }
  return null
}

/**
 * Calls that are waiting, not working: status reads, sleeps, `watch`, `research wait|watch` and
 * reads of a background task. An unchanged result is expected from them, so the repeat detectors
 * leave them to the poll guard and the auto-watch nudge.
 */
export function isPollerCall(input: HookInput): boolean {
  const name = toolName(input)
  if (TASK_OUTPUT_TOOLS.has(name)) {
    return true
  }
  const command = bashCommand(input)
  if (command === undefined) {
    return false
  }
  return segmentsOf(command).some((segment) => {
    const words = commandWords(segment)
    const program = basename(words[0] ?? '')
    if (['sleep', 'watch', 'nvidia-smi', 'squeue', 'sacct'].includes(program)) {
      return true
    }
    if ((program === 'aster' || program === 'orca') && words[1] === 'research') {
      return ['status', 'wait', 'watch'].includes(readString(words[2]) ?? '')
    }
    return pollOfSegment(segment) !== null
  })
}
