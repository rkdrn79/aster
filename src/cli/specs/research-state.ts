import type { CommandSpec } from '../args'
import { GLOBAL_FLAGS } from '../args'
import { CLI_NAME } from '../../shared/product-brand'

const NOTE_SECTIONS = 'goal|assumptions|dead-ends|open-questions|next-step'

export const RESEARCH_STATE_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['research', 'state', 'brief'],
    summary: "Print the project's state brief for a fresh agent session",
    usage: `${CLI_NAME} research state brief [--project <path>] [--session <id>] [--max-chars <n>] [--code-facts-only] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'project', 'session', 'max-chars', 'code-facts-only'],
    notes: [
      'Experiments and Runs with their state, running jobs and active watches, the claims table, recent decisions, and the notes the agent wrote with `research state note`.',
      "--session names a Claude or Codex session (or its transcript file); the brief then quotes that session's last user request.",
      'Trimmed to --max-chars (default 9000), oldest finished Runs, claims and decisions first.',
      "The latest copy is saved in the project's git-ignored local state folder (.aster/local/state/brief.md)."
    ],
    examples: [
      `${CLI_NAME} research state brief`,
      `${CLI_NAME} research state brief --session 5f3c2a1e-8d7b-4c39-9a1e-2b6f0d4c8e71 --max-chars 6000`
    ]
  },
  {
    path: ['research', 'state', 'note'],
    summary: 'Write one agent-filled section of the state brief',
    usage: `${CLI_NAME} research state note --section <${NOTE_SECTIONS}> (--text <text> | --clear) [--project <path>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'project', 'section', 'text', 'clear'],
    notes: [
      'Keep each section short: the goal and current phase, assumptions to verify, dead ends already tried, open questions, and the next step.',
      // The UNVERIFIED form follows Hermes' EPISTEMIC_STANCE_RULE (MIT, © 2025 Nous Research).
      'Write each assumption as one line: `UNVERIFIED: <claim> — <basis>; check: <command>`.',
      'A new note replaces the section; --clear empties it.'
    ],
    examples: [
      `${CLI_NAME} research state note --section next-step --text 'Compare lora-r16 seeds 1-3 once the SLURM job ends'`
    ]
  },
  {
    path: ['research', 'evidence'],
    summary: 'Say what a Run or claim has actually proved, from its records',
    usage: `${CLI_NAME} research evidence <ref> [--project <path>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'ref', 'project'],
    positionalArgs: ['ref'],
    notes: [
      '<ref> is a Run (<experiment>/<run-id>) or a claim (claim:<id>).',
      'Run stages: planned, launched, running, reported, measured, verified; or failed, blocked, cancelled, stale. Claim stages: proposed, linked, supported, audited. Shown as `Run · reported`.',
      "Computed from run.json, the metrics file and the claim audit, never from what an agent says. A Run's exit counts only when `run exec` (or the remote-run sync) captured it itself, not when `run finish` reported it.",
      'The answer lists its basis: the records (run exit, metrics file, claim audit) with a sha256 and a time. Write nothing above the stage: `reproduced`, `significant` and `confirmed` need `verified`.'
    ],
    examples: [
      `${CLI_NAME} research evidence lora-r16/seed-42`,
      `${CLI_NAME} research evidence claim:claim-3 --json`
    ]
  }
]
