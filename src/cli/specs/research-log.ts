import type { CommandSpec } from '../args'
import { GLOBAL_FLAGS } from '../args'
import { CLI_NAME } from '../../shared/product-brand'

const LOG_EXCERPT_NOTES = [
  'Returns excerpts only: line numbers with a few lines of context, capped at 12 KB. Lines read like grep -n: `N:` is a match, `N-` is context.',
  'Reads the Run folders on this host. On an SSH host, run it there, in an Aster terminal on that host.'
]

export const RESEARCH_LOG_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['research', 'log', 'show'],
    summary:
      'Read a Run log as excerpts: its digest, the last lines, or the lines matching a regex',
    usage: `${CLI_NAME} research log show --run <experiment>/<run-id> [--project <path>] [--tail <n>] [--grep <regex>] [--context <n>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'run', 'project', 'tail', 'grep', 'context'],
    notes: [
      'No --tail or --grep: the Run digest (state, last metrics, error hits such as OOM, Traceback, NaN, CUDA error and Killed, the SLURM state, and the last 20 stderr lines when it failed) followed by the last 20 log lines.',
      '--tail <n>: the last n lines, at most 200.',
      '--grep <regex>: the newest matching lines, case-insensitive, each with --context lines around it (default 2, at most 5). With --tail <n>, n excerpts instead of the default 10.',
      ...LOG_EXCERPT_NOTES,
      'Read this instead of tailing train.log yourself: a log is large and every line you read costs tokens on every later turn.'
    ],
    examples: [
      `${CLI_NAME} research log show --run lora-r16/seed-42`,
      `${CLI_NAME} research log show --run lora-r16/seed-42 --grep 'CUDA|Traceback' --tail 3`,
      `${CLI_NAME} research log show --run lora-r16/seed-42 --tail 50 --json`
    ]
  },
  {
    path: ['research', 'log', 'search'],
    summary: 'Search the Run logs of a project for text, as excerpts with line numbers',
    usage: `${CLI_NAME} research log search <query> [--project <path>] [--run <experiment>/<run-id>] [--limit <n>] [--context <n>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'query', 'project', 'run', 'limit', 'context'],
    positionalArgs: ['query'],
    notes: [
      '<query> is case-insensitive text; wrap it in slashes for a regular expression, e.g. /OOM|out of memory/.',
      'Newest log first, at most --limit excerpts (default 10, at most 50) and three per Run. A log over 32 MiB is read from its last 32 MiB, and the search stops after 256 MiB in all.',
      ...LOG_EXCERPT_NOTES
    ],
    examples: [
      `${CLI_NAME} research log search "out of memory"`,
      `${CLI_NAME} research log search '/nan|inf/' --run lora-r16/seed-42 --limit 5 --json`
    ]
  }
]
