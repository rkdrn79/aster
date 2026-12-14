import type { CommandSpec } from '../args'
import { GLOBAL_FLAGS } from '../args'
import { CLI_NAME } from '../../shared/product-brand'

const RUN_TARGET_FLAGS = ['run', 'project', 'server']

/** The one thing an agent must do to wait for a Run or job, so the wait costs no tokens. */
export const RESEARCH_WATCH_END_TURN_NOTE =
  'Create the watch, then end your turn. Aster wakes you with the result. Do not start heartbeat or sleep loops.'

/** Printed once a watch exists, so the agent does not create a second one. */
export const RESEARCH_WATCH_CREATED_NOTE =
  'Now end your turn. Aster wakes you with the result. Do not start heartbeat or sleep loops.'

/** What to do when a wake-up did not arrive, so the agent checks once instead of polling. */
export const RESEARCH_WATCH_DELIVERY_FAILED_NOTE = `If you are woken by "watch delivery failed" or the user says nothing happened, check \`${CLI_NAME} research watch list\` and the job state once, then continue.`

export const RESEARCH_RUN_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['research', 'host', 'prepare'],
    summary: 'Install the research tools needed on this SSH project host',
    usage: `${CLI_NAME} research host prepare`,
    allowedFlags: [...GLOBAL_FLAGS]
  },
  {
    path: ['research', 'host', 'tools'],
    summary: 'Show Node, npm and PDF compiler readiness on this host',
    usage: `${CLI_NAME} research host tools`,
    allowedFlags: [...GLOBAL_FLAGS]
  },
  {
    path: ['research', 'harness-path'],
    summary: 'Print the version-matched local research harness CLI path',
    usage: `${CLI_NAME} research harness-path [--json]`,
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Use this path with Node to initialize research folders and record or verify Experiments and Runs.',
      'The path belongs to this Aster installation. Resolve it again after an app update or on another host.',
      "On an SSH host Aster manages, this prints the harness shipped with that host's Aster runtime.",
      '--json adds node: a Node executable that runs the harness when the host has none (null in the desktop app).'
    ]
  },
  {
    path: ['research', 'status'],
    summary: 'Read one Run: execution, SLURM job, last and best metrics, log tail, watches',
    usage: `${CLI_NAME} research status --run <experiment>/<run-id> [--project <path>] [--server <name>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, ...RUN_TARGET_FLAGS],
    notes: [
      'The Run is .aster/experiments/<experiment>/runs/<run-id>/ under the project root (research/experiments/... in projects set up before .aster).',
      '--project defaults to the folder above the current directory that holds .aster/project.json (or research/project.json), or to the project of a job linked with gpu submit --link-run.',
      'Run execution is what run.json records; an agent finishing its turn never makes a Run succeed.'
    ],
    examples: [
      `${CLI_NAME} research status --run lora-r16/seed-42 --json`,
      `${CLI_NAME} research status --run lora-r16/seed-42 --server my-cluster --project /scratch/me/my-paper`
    ]
  },
  {
    path: ['research', 'tokens'],
    summary: 'Show what Claude Code sessions in a project spent in tokens, and where',
    usage: `${CLI_NAME} research tokens [--project <path>] [--server <name>] [--since <7d|24h|ISO|all>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'project', 'server', 'since'],
    notes: [
      'Reads the Claude Code transcripts of sessions started in the project folder, on the host that ran them; --server names a paired Aster server and needs --project.',
      'Sessions count toward the Runs whose run.json records their session ID; the rest show as (no Run).',
      '"Where cache reads went" charges each call to the step right before it: a job poll, a file read, a search, an edit, a shell command, a subagent or a message.',
      '--since defaults to 7d. The first read of a large project can take a while; later reads only parse what was appended.'
    ],
    examples: [
      `${CLI_NAME} research tokens`,
      `${CLI_NAME} research tokens --server my-cluster --project /scratch/me/my-paper --since all --json`
    ]
  },
  {
    path: ['research', 'watch'],
    summary: 'Wake this agent when a Run or a SLURM job ends, fails, stalls, or logs a pattern',
    usage: `${CLI_NAME} research watch (--run <experiment>/<run-id>[,<run>...] [--project <path>] | --job <slurm-job-id>[,<id>...]) --on <condition>[,<condition>...] [--server <name>] [--notify self|none] [--message <text>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, ...RUN_TARGET_FLAGS, 'job', 'on', 'notify', 'message'],
    repeatableFlags: ['on'],
    notes: [
      RESEARCH_WATCH_END_TURN_NOTE,
      '--run watches a harness Run: exit (any end), failed, succeeded, nan, stall:<minutes>, metric:<name><op><value> with op < <= > >=, log:<regex>.',
      '--job watches a plain SLURM job (sbatch or gpu submit): exit, failed, succeeded, started (left PENDING), stall:<minutes> (no new output in its StdOut file) and log:<regex> on that file. --server names the host the job runs on; omit it for this host.',
      'Quote metric and log conditions for the shell. log:<regex> takes the rest of its value, so put it last or in its own --on.',
      'Each condition fires once. When the Run or job ends without a matching end condition, the watch still reports the end and closes.',
      'Aster checks every 15 s on this host and every 60 s over SSH, and wakes this agent with the evidence once its turn is over. Do not poll with sleep, squeue, sacct or tail meanwhile.',
      '`# aster: allow-wait` is only for a one-off check while debugging, never for waiting.',
      RESEARCH_WATCH_DELIVERY_FAILED_NOTE,
      '--notify none sends only a desktop and phone notification.',
      '--job a,b,c or --run x,y with --on all-exit, any-exit or any-failed is a sweep: one watch per target, ONE wake-up for the set (all-exit when every target ended; any-exit when the first did; any-failed when one failed). It lists every target with its end state and the log tail of those that went wrong, then closes: the targets still running are no longer watched. Use a sweep, not one watch per job.',
      'Aster also sends one wake-up per chat for watches that fire close together (within a few minutes), at most a few per hour, and holds what ended while Aster was not running (see `research watch wake`). The person picks this under Settings > Research > When jobs end.',
      `For a job that should end within about 25 minutes, \`${CLI_NAME} research wait\` run in the background costs nothing too and needs no watch.`
    ],
    examples: [
      `${CLI_NAME} research watch --job 123456 --on exit`,
      `${CLI_NAME} research watch --job 123456 --server my-cluster --on failed,stall:30 --on 'log:CUDA out of memory'`,
      `${CLI_NAME} research watch --run lora-r16/seed-42 --on failed,nan,stall:30 --on 'log:OOM|Traceback'`,
      `${CLI_NAME} research watch --run lora-r16/seed-42 --on 'metric:val_loss<0.3,exit' --message 'compare against baseline-r8'`,
      `${CLI_NAME} research watch --job 123456,123457,123458 --server my-cluster --on all-exit`,
      `${CLI_NAME} research watch --run lora-r16/seed-42,lora-r16/seed-43 --on any-failed,all-exit`
    ]
  },
  {
    path: ['research', 'watch', 'list'],
    summary: 'List Run and job watches, what they wait for, and what fired',
    usage: `${CLI_NAME} research watch list [--run <experiment>/<run-id> | --job <slurm-job-id>] [--all] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'run', 'job', 'all'],
    notes: ['Active watches by default; --all adds finished and cancelled ones from the last week.']
  },
  {
    path: ['research', 'watch', 'wake'],
    summary: 'Wake the agent for watch events Aster held while it was not running',
    usage: `${CLI_NAME} research watch wake (<watch-or-sweep-id> | --all) [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'id', 'all'],
    positionalArgs: ['id'],
    notes: [
      'After Aster was closed or the machine slept, what ended meanwhile is not sent to an agent on its own: the person is notified, and `research watch list` shows it as held.',
      'This releases it. One message per chat carries everything released, whatever the batch window or the hourly limit says.',
      'A sweep id (s-…) releases all its members.'
    ],
    examples: [
      `${CLI_NAME} research watch wake w-1a2b3c4d5e`,
      `${CLI_NAME} research watch wake --all`
    ]
  },
  {
    path: ['research', 'watch', 'cancel'],
    summary: 'Cancel a Run or job watch',
    usage: `${CLI_NAME} research watch cancel <id> [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'id'],
    positionalArgs: ['id'],
    notes: ['A sweep id (s-…) cancels all its members.'],
    examples: [`${CLI_NAME} research watch cancel w-1a2b3c4d5e`]
  }
]
