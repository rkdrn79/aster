import type { CommandSpec } from './args'
import { CLI_NAME, PRODUCT_NAME } from '../shared/product-brand'

type RootHelpRow = readonly [names: readonly string[], summary: string]

// Why an index: agents read `--help` into their context, and the full command list cost ~25k
// characters there. Each group's own `--help` still lists its commands and flags.
export const ROOT_HELP_GROUPS: readonly { title: string; rows: readonly RootHelpRow[] }[] = [
  {
    title: 'Startup',
    rows: [
      [['open'], `Launch ${PRODUCT_NAME} and wait for its runtime`],
      [['serve'], `Run a headless ${PRODUCT_NAME} runtime server or service`],
      [['status'], 'Show app, runtime and graph readiness']
    ]
  },
  {
    title: 'Research',
    rows: [
      [
        ['research'],
        'Run status, watches that wake you, job waits, log excerpts, harness path, host tools'
      ],
      [['gpu'], 'GPU budget status, SLURM job submission, VRAM fit estimate']
    ]
  },
  {
    title: 'Agents',
    rows: [
      [['agent'], 'Launch an agent in a worktree; status hooks'],
      [['orchestration'], 'Messages, tasks, workers and decision gates between agents'],
      [['search'], 'Full-text search of agent sessions'],
      [['account'], 'Managed agent accounts on this host'],
      [['skills'], 'Version-matched skill guides: list, get, install, update'],
      [['agent-context'], 'Machine-readable command schema for agents'],
      [['claude-teams'], 'Start Claude Code Agent Teams in this terminal']
    ]
  },
  {
    title: 'Workspaces',
    rows: [
      [['project'], 'Durable projects and their host setups'],
      [['repo'], 'Registered repos, base refs and ref search'],
      [['worktree'], 'List, create, update and remove worktrees'],
      [['file'], 'Open files, diffs and changed files as tabs'],
      [['reference'], 'Attach review and issue URLs to a workspace']
    ]
  },
  {
    title: 'Terminals and hosts',
    rows: [
      [['terminal'], 'List, read, send to, wait on, split and close terminals'],
      [['terminal-daemon'], 'Terminal daemon status and restart'],
      [['host'], `Targetable machines and this runtime's name`],
      [['environment'], `Saved remote ${PRODUCT_NAME} runtimes`],
      [['vm'], 'Validate a per-workspace environment recipe']
    ]
  },
  {
    title: 'Integrations',
    rows: [
      [['linear', 'jira'], 'Read and write issues'],
      [['slack'], 'Bridge Slack messages to a workspace agent'],
      [['automations'], 'Scheduled automations and their runs'],
      [['artifacts'], 'Share HTML or Markdown files'],
      [['computer'], 'Computer use: app snapshots, clicks, typing'],
      [['emulator'], 'iOS Simulator and Android emulator control'],
      [['speech'], 'Voice dictation keys'],
      [['diagnostics'], 'Memory snapshots for bug reports'],
      [['profile'], 'Profile-state backups and recovery']
    ]
  },
  {
    title: 'Browser',
    rows: [
      [['tab'], 'Browser tabs and session profiles'],
      [['browser'], 'Browser identity on this host']
    ]
  }
]

function topLevelNames(specs: readonly CommandSpec[]): string[] {
  return [...new Set(specs.filter((spec) => spec.hidden !== true).map((spec) => spec.path[0]))]
}

function wrapNames(names: readonly string[], indent: string, width: number): string[] {
  const lines: string[] = []
  let line = indent
  for (const name of names) {
    const next = line === indent ? `${line}${name}` : `${line}, ${name}`
    if (next.length > width && line !== indent) {
      lines.push(`${line},`)
      line = `${indent}${name}`
    } else {
      line = next
    }
  }
  if (line !== indent) {
    lines.push(line)
  }
  return lines
}

/** The root `--help`: one line per command group; any other top-level verb is a browser verb. */
export function formatRootHelp(specs: readonly CommandSpec[]): string {
  const listed = new Set(
    ROOT_HELP_GROUPS.flatMap((group) => group.rows.flatMap(([names]) => names))
  )
  const browserVerbs = topLevelNames(specs).filter((name) => !listed.has(name))
  const lines = [
    CLI_NAME,
    '',
    `Usage: ${CLI_NAME} <command> [options]`,
    '',
    `Run \`${CLI_NAME} <group> --help\` to list a group's commands, and \`${CLI_NAME} <command> --help\` for its flags.`
  ]
  for (const group of ROOT_HELP_GROUPS) {
    lines.push('', `${group.title}:`)
    for (const [names, summary] of group.rows) {
      lines.push(`  ${names.join(', ').padEnd(18)} ${summary}`)
    }
  }
  if (browserVerbs.length > 0) {
    lines.push(
      `  Page verbs (\`${CLI_NAME} <verb> --help\`):`,
      ...wrapNames(browserVerbs, '    ', 96)
    )
  }
  lines.push(
    '',
    'Common flags:',
    ...[
      ['--json', 'Machine-readable output; prefer it in scripts and agents'],
      ['--worktree <sel>', 'identity:<id>, branch:<name>, issue:<n>, path:<path>, name:<label>'],
      ['--terminal <handle>', `Handle from \`${CLI_NAME} terminal list --json\``],
      ['--environment <sel>', 'A saved remote runtime (--pairing-code <code> for a new one)']
    ].map(([flag, summary]) => `  ${flag.padEnd(19)} ${summary}`),
    '',
    `Most commands need a running ${PRODUCT_NAME}; run \`${CLI_NAME} open\` first.`
  )
  return lines.join('\n')
}
