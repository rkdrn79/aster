import type { CommandSpec } from '../args'
import { GLOBAL_FLAGS } from '../args'
import { CLI_NAME } from '../../shared/product-brand'
import {
  formatResearchWaitDuration,
  RESEARCH_WAIT_DEFAULT_TIMEOUT_MS
} from '../../shared/research/research-wait'

const DEFAULT_TIMEOUT = formatResearchWaitDuration(RESEARCH_WAIT_DEFAULT_TIMEOUT_MS)

/** The one thing an agent must do with `research wait`, so the wait costs no tokens. */
export const RESEARCH_WAIT_BACKGROUND_NOTE =
  'Run this with run_in_background: true (Claude Code Bash tool), then end your turn. Claude wakes you once when it exits. It prints nothing while it waits: do not read its output file, sleep or poll.'

export const RESEARCH_WAIT_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['research', 'wait'],
    summary: 'Block until SLURM jobs or Runs end, at no token cost; run it in the background',
    usage: `${CLI_NAME} research wait (--job <slurm-job-id>[,<id>...] | --run <experiment>/<run-id>[,<run>...]) [--all | --any] [--server <name>] [--project <path>] [--timeout <duration>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'job', 'run', 'all', 'any', 'server', 'project', 'timeout'],
    notes: [
      RESEARCH_WAIT_BACKGROUND_NOTE,
      'It reads sacct/squeue (jobs) or run.json (Runs) itself, every 30 s and slowing to 120 s, so it costs no model calls while it waits.',
      '--all (the default) waits for every item to end; --any returns when the first one does, listing the rest as still running.',
      'At the end it prints one line per item: state, exit code, elapsed time, last metrics (Runs), and the last 5 log lines of any that did not succeed.',
      `--timeout defaults to ${DEFAULT_TIMEOUT} (90s, 25m, 2h, 1h30m), under Claude's own limit for a background command: 30 minutes unless the Bash call passes timeout (up to 7200000 ms). A longer --timeout is killed by Claude first unless it does. On timeout it prints "still running" and the exact \`${CLI_NAME} research watch\` command to hand the same items over to.`,
      'Exit codes: 0 every ended item succeeded; 2 an item failed, was cancelled, timed out in SLURM or left the queue unread; 75 this wait timed out with items still running; 1 error.',
      `This is Claude-only: it ends with the Claude process and tells no person. For other agents, jobs expected to run longer than about ${DEFAULT_TIMEOUT}, or when a person should be notified, create \`${CLI_NAME} research watch\` instead.`,
      '--job names plain SLURM jobs (--server for a job on another host); --run names harness Runs (--project, --server as in `research status`). A job SLURM does not know, or a Run with no run.json, fails at once.'
    ],
    examples: [
      `${CLI_NAME} research wait --job 123456`,
      `${CLI_NAME} research wait --job 123456,123457,123458 --server my-cluster --timeout 40m`,
      `${CLI_NAME} research wait --run lora-r16/seed-42,lora-r16/seed-43 --any --json`
    ]
  }
]
