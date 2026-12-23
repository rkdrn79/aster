import { readFile } from 'node:fs/promises'
import { integerOption } from './research-cli-arguments.mjs'
import { exitAfter, exitWithParent } from './research-cli-deadline.mjs'
import { HarnessError } from './research-harness-error.mjs'
import {
  buildResearchStateBrief,
  DEFAULT_STATE_BRIEF_TIME_BUDGET_MS,
  STATE_NOTE_SECTIONS,
  writeResearchStateBrief,
  writeStateNote
} from './research-state-brief.mjs'

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** `--watches FILE|-`: the app's watch list (an array, or `{ watches }`), which the harness cannot read. */
async function watchesOption(options) {
  const source = options['--watches']
  if (source === undefined) {
    return undefined
  }
  let parsed
  try {
    parsed = JSON.parse(source === '-' ? await readStdin() : await readFile(source, 'utf8'))
  } catch (error) {
    throw new HarnessError('invalid_argument', `--watches must name a JSON file: ${error.message}`)
  }
  const watches = Array.isArray(parsed) ? parsed : parsed?.watches
  if (!Array.isArray(watches)) {
    throw new HarnessError('invalid_argument', '--watches must hold an array of watches')
  }
  return watches
}

/** Past its budget plus this, a brief process ends itself even mid-read. */
const BRIEF_HARD_GRACE_MS = 6000

export const commands = {
  'state brief': {
    spec: {
      values: ['--session', '--max-chars', '--watches', '--time-budget-ms'],
      repeatable: ['--panel'],
      booleans: ['--code-facts-only']
    },
    // Why: a step the budget gave up on may still be reading; nobody needs its result.
    exitWhenDone: true,
    run: async ({ project, options }) => {
      const timeBudgetMs =
        integerOption(options, '--time-budget-ms') ?? DEFAULT_STATE_BRIEF_TIME_BUDGET_MS
      exitAfter(timeBudgetMs + BRIEF_HARD_GRACE_MS, 'state brief')
      exitWithParent()
      const brief = await buildResearchStateBrief(project, {
        sessionId: options['--session'],
        timeBudgetMs,
        maxChars: integerOption(options, '--max-chars'),
        watches: await watchesOption(options),
        openPanels: options['--panel'],
        notes: !options['--code-facts-only']
      })
      const { path, ...saved } = await writeResearchStateBrief(project, brief)
      // `path`: the saved Markdown, absolute, so a hook can name it in compaction instructions.
      return { path, markdown: brief.markdown, brief: brief.json, saved }
    }
  },
  'state note': {
    spec: { values: ['--section', '--text'], booleans: ['--clear'], required: ['--section'] },
    run: ({ project, options }) =>
      writeStateNote(project, {
        section: options['--section'],
        text: options['--text'],
        clear: Boolean(options['--clear'])
      })
  }
}

export const textOutput = {
  'state brief': (result) => result.markdown.trimEnd(),
  'state note': (result) =>
    result.cleared
      ? `Cleared the ${result.section} note in ${result.path}.`
      : `Saved the ${result.section} note to ${result.path}.`
}

export const usage = `
State brief (for a fresh agent session; latest copy in the git-ignored local state folder)
  state brief [--session ID|TRANSCRIPT] [--max-chars N] [--watches FILE|-] [--panel TEXT]...
              [--code-facts-only] [--time-budget-ms MS]
                                         Experiments (counts and the latest Runs), running jobs
                                         and watches, claims, recent decisions, the last user
                                         request (from the session's transcript) and the
                                         agent's notes, trimmed to N characters (default 9000)
                                         oldest items first; what is not read within MS
                                         (default 2000) is named as left out
  state note --section ${STATE_NOTE_SECTIONS.join('|')} (--text TEXT | --clear)
                                         Fill one agent-written section of the brief. Write
                                         each assumption as one line:
                                         UNVERIFIED: <claim> — <basis>; check: <command>
`
