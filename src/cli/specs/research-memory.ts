import type { CommandSpec } from '../args'
import { GLOBAL_FLAGS } from '../args'
import { CLI_NAME } from '../../shared/product-brand'

const TYPES = 'claim|decision|lesson|dead-end|assumption|server-fact'
const REASONS =
  'duplicate|incorrect_scope|insufficient_evidence|operator_request|superseded|run_not_verified'
const PERSON_NOTE =
  "The person decides. Inside an agent, pass --user-said with the person's own words when they told you to; Aster records them."

export const RESEARCH_MEMORY_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['research', 'memory', 'propose'],
    summary: "Propose one fact for the project's reviewed memory",
    usage: `${CLI_NAME} research memory propose --type <${TYPES}> --summary <text> [--scope <project|experiment:slug|run:experiment/run|server:name>] [--tag <t>]... [--source <run:experiment/run|claim:id|chat:id|person:name>] [--replaces <id>] [--project <path>] [--json]`,
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'project',
      'type',
      'summary',
      'scope',
      'tag',
      'source',
      'replaces'
    ],
    repeatableFlags: ['tag'],
    notes: [
      'One fact in at most 280 characters. Claims and decisions wait for the person (a card in Aster); lessons, dead ends, server facts and `UNVERIFIED: <claim> — <basis>; check: <command>` assumptions are remembered at once and are short-lived (stale after 14 days, archived after 30 unless pinned).',
      'A claim cites its evidence: --source run:<experiment>/<run> or claim:<id>.',
      'Refused: secrets, logs, transcripts, relative time like "yesterday", progress notes, instructions to a reader, and duplicates. A correction uses --replaces <id>; the old record moves to history.',
      'Read the rules first: `aster skills get aster-core --reference project-memory`.'
    ],
    examples: [
      `${CLI_NAME} research memory propose --type dead-end --summary "Cosine restarts did not help r8 (lora-rank/seed-4)" --scope experiment:lora-rank`
    ]
  },
  {
    path: ['research', 'memory', 'approve'],
    summary: 'Approve a memory candidate (the person decides)',
    usage: `${CLI_NAME} research memory approve --id <id> [--user-said <text>] [--project <path>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'project', 'id', 'user-said'],
    notes: [PERSON_NOTE]
  },
  {
    path: ['research', 'memory', 'reject'],
    summary: 'Reject a memory candidate with a reason',
    usage: `${CLI_NAME} research memory reject --id <id> --reason <${REASONS}> [--note <text>] [--user-said <text>] [--project <path>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'project', 'id', 'reason', 'note', 'user-said'],
    notes: [PERSON_NOTE, 'A rejected text is kept in history and cannot be proposed again.']
  },
  {
    path: ['research', 'memory', 'defer'],
    summary: 'Leave a memory candidate for later, with a reason',
    usage: `${CLI_NAME} research memory defer --id <id> --reason <${REASONS}> [--note <text>] [--user-said <text>] [--project <path>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'project', 'id', 'reason', 'note', 'user-said'],
    notes: [PERSON_NOTE, 'A candidate nobody decides for 30 days expires into history.']
  },
  {
    path: ['research', 'memory', 'list'],
    summary: 'List memory candidates and records',
    usage: `${CLI_NAME} research memory list [--state <current|pending|deferred|approved|rejected|history|all>] [--type <type>] [--project <path>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'project', 'state', 'type']
  },
  {
    path: ['research', 'memory', 'show'],
    summary: 'Show one memory record and its earlier revisions',
    usage: `${CLI_NAME} research memory show --id <id> [--project <path>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'project', 'id']
  },
  {
    path: ['research', 'memory', 'recall'],
    summary: 'Recall the reviewed memory that fits a token budget',
    usage: `${CLI_NAME} research memory recall [--budget <tokens>] [--query <text>] [--experiment <slug>] [--strong] [--limit <n>] [--exclude <id>]... [--project <path>] [--json]`,
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'project',
      'budget',
      'query',
      'experiment',
      'strong',
      'limit',
      'exclude'
    ],
    repeatableFlags: ['exclude'],
    notes: [
      'Pinned items first, then the active Experiment, then relevance to --query. Default budget 900 tokens; items that do not fit are listed as omitted.',
      '--strong keeps only records the query matches closely.'
    ]
  },
  {
    path: ['research', 'memory', 'edit'],
    summary: 'Edit, pin or keep an approved memory (the person decides)',
    usage: `${CLI_NAME} research memory edit --id <id> [--summary <text>] [--tag <t>]... [--pin | --unpin] [--keep] [--user-said <text>] [--project <path>] [--json]`,
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'project',
      'id',
      'summary',
      'tag',
      'pin',
      'unpin',
      'keep',
      'user-said'
    ],
    repeatableFlags: ['tag'],
    notes: [
      PERSON_NOTE,
      'A new summary makes a new revision and keeps the old one in history. --keep restarts the 14 and 30 day clock; a pinned record never ages.'
    ]
  },
  {
    path: ['research', 'memory', 'retire'],
    summary: 'Move an approved memory to history (the person decides)',
    usage: `${CLI_NAME} research memory retire --id <id> [--reason <${REASONS}>] [--user-said <text>] [--project <path>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'project', 'id', 'reason', 'user-said'],
    notes: [PERSON_NOTE]
  },
  {
    path: ['research', 'memory', 'sweep'],
    summary: 'Archive short-lived memory that nobody kept',
    usage: `${CLI_NAME} research memory sweep [--project <path>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'project']
  }
]
