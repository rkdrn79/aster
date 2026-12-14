import { CLI_NAME, PRODUCT_NAME } from '../shared/product-brand'
// Why: the shared --focus line describes terminal create's terminal session.
const FILE_OPEN_FOCUS_HELP = `--focus                Bring the user to the file (switches ${PRODUCT_NAME}'s window to its worktree)`

/** Per-command flag help, kept out of the shared help chain it would crowd. */
const COMMAND_SCOPED_FLAG_HELP: Record<string, Record<string, string>> = {
  'reference add': {
    url: '--url <url-or-jira-key> Full review/issue URL or Jira key; use positionals or repeated --url',
    'reference-site': `--reference-site <id> Jira site for bare keys; see ${CLI_NAME} jira connection`
  },
  'reference remove': {
    url: '--url <url>            Full review or issue URL; pass all URLs positionally or all as repeated --url',
    key: '--key <key>            Opaque key from reference list; repeat for several'
  },
  'reference find': {
    query: '--query <url-or-key>   Full URL or native issue key such as STA-1234',
    repo: '--repo <selector>      Filter by workspace repository membership',
    'include-archived': '--include-archived     Include archived workspaces',
    limit: '--limit <n>            Maximum matching workspaces (default 50)'
  },
  'worktree create': {
    reference:
      '--reference <url-or-jira-key> Attach an issue/review URL or Jira key; repeat for several',
    'reference-site': `--reference-site <id> Jira site for bare keys; see ${CLI_NAME} jira connection`,
    pr: '--pr <number>          Linked GitHub pull request number',
    'gitlab-issue': '--gitlab-issue <number|url> Linked GitLab issue in the source project',
    'gitlab-mr': '--gitlab-mr <number|url> Linked GitLab merge request in the source project'
  },
  'skills get': {
    full: '--full                 Print the full guide with bundled references',
    reference: '--reference <name>     Print one bundled reference by name',
    references: '--references           List the bundled reference names for a topic'
  },
  'environment update': {
    force: '--force                Restart over running terminals instead of deferring the update'
  },
  'environment recover': {
    'accept-changed-state':
      '--accept-changed-state Restore the prelaunch snapshot over state a rejected build changed',
    yes: '--yes                  Confirm discarding what the rejected build changed'
  },
  'environment stop': {
    yes: '--yes                  Confirm stopping the server and unlinking it from this machine'
  },
  'file open': {
    line: '--line <n>             Cursor line (1-based)',
    column: '--column <n>           Cursor column (1-based; requires --line)',
    focus: FILE_OPEN_FOCUS_HELP
  },
  'file diff': {
    focus: FILE_OPEN_FOCUS_HELP
  },
  'file open-changed': {
    focus: FILE_OPEN_FOCUS_HELP
  },
  'skills install': {
    agent: '--agent <names>        Comma-separated install targets; default is detected agents'
  },
  'worktree set': {
    unread: '--unread               Mark the workspace unread in the sidebar',
    read: '--read                 Mark the workspace read, clearing the unread dot'
  },
  search: {
    query: '--query <text>         Search text; also accepted as the positional argument',
    scope: '--scope <corpus>       conversation (user and assistant turns) or all (default)',
    fresh: '--fresh                Wait up to 5s for the host to reconcile its index first',
    limit: '--limit <n>            Hits per page (default 20, maximum 100)',
    cursor: '--cursor <cursor>      Opaque cursor printed by the previous page of this search',
    agent: '--agent <id>           Restrict to one agent; repeat for several',
    path: '--path <path>          Restrict to an execution-host path; repeat for several',
    since: '--since <iso>          Only sessions updated at or after this ISO 8601 timestamp',
    sort: '--sort <order>         relevance (default) or newest',
    debug: '--debug                Include the planner route the host used',
    'index-status': '--index-status         Report the index instead of searching'
  },
  'research memory propose': {
    project: '--project <path>       Research project folder; default: the one around this folder',
    type: '--type <type>          claim, decision, lesson, dead-end, assumption or server-fact',
    summary: '--summary <text>      The one fact, at most 280 characters',
    scope:
      '--scope <scope>        project (default), experiment:<slug>, run:<experiment>/<run> or server:<name>',
    tag: '--tag <tag>            Short label; repeat for several',
    source: '--source <source>      run:<experiment>/<run>, claim:<id>, chat:<id> or person:<name>',
    replaces: '--replaces <id>       The approved record this one corrects; it moves to history'
  },
  'research memory approve': {
    id: '--id <id>              Memory ID, like mem-12',
    'user-said': "--user-said <text>    The person's own words, when they told you to decide"
  },
  'research memory reject': {
    id: '--id <id>              Memory ID, like mem-12',
    reason:
      '--reason <code>        duplicate, incorrect_scope, insufficient_evidence, operator_request, superseded or run_not_verified',
    note: "--note <text>          Why, in the person's words",
    'user-said': "--user-said <text>    The person's own words, when they told you to decide"
  },
  'research memory defer': {
    id: '--id <id>              Memory ID, like mem-12',
    reason:
      '--reason <code>        duplicate, incorrect_scope, insufficient_evidence, operator_request, superseded or run_not_verified',
    note: "--note <text>          Why, in the person's words",
    'user-said': "--user-said <text>    The person's own words, when they told you to decide"
  },
  'research memory list': {
    state:
      '--state <state>        current (default), pending, deferred, approved, rejected, history or all',
    type: '--type <type>          Only this type'
  },
  'research memory show': { id: '--id <id>              Memory ID, like mem-12' },
  'research memory recall': {
    budget: '--budget <tokens>     Token budget (default 900)',
    query: '--query <text>        What the person last asked; ranks by relevance',
    experiment: '--experiment <slug>   The active Experiment; its records rank first after pins',
    strong: '--strong               Only records the query matches closely',
    limit: '--limit <n>            At most this many records',
    exclude: '--exclude <id>        Leave out a record already shown; repeat for several'
  },
  'research memory edit': {
    id: '--id <id>              Memory ID, like mem-12',
    summary: '--summary <text>      New summary; the old one stays in history',
    tag: '--tag <tag>            Replace the tags; repeat for several',
    pin: '--pin                  Never age this record out',
    unpin: '--unpin                Let this record age again',
    keep: '--keep                 Restart the 14 and 30 day clock',
    'user-said': "--user-said <text>    The person's own words, when they told you to decide"
  },
  'research memory retire': {
    id: '--id <id>              Memory ID, like mem-12',
    reason: '--reason <code>        Closed reason code (default operator_request)',
    'user-said': "--user-said <text>    The person's own words, when they told you to decide"
  },
  'research state brief': {
    project: '--project <path>       Research project folder; default: the one around this folder',
    session:
      '--session <id>         Claude or Codex session (or transcript) to quote the last request of',
    'max-chars': '--max-chars <n>        Longest brief in characters (default 9000)',
    'code-facts-only': '--code-facts-only      Leave out the notes the agent wrote'
  },
  'research state note': {
    project: '--project <path>       Research project folder; default: the one around this folder',
    section: '--section <name>       goal, assumptions, dead-ends, open-questions or next-step',
    text: '--text <text>          The section, replacing what it said',
    clear: '--clear                Empty the section'
  }
}

export function formatCommandScopedFlagHelp(command: string, flag: string): string | undefined {
  return COMMAND_SCOPED_FLAG_HELP[command]?.[flag]
}
