import { realpath } from 'node:fs/promises'
import { integerOption } from './research-cli-arguments.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { digestLines, writeRunDigest } from './research-log-digest.mjs'
import { searchLogText, searchRunLogs, showLogText, showRunLog } from './research-log-excerpts.mjs'
import { resolveRunReference } from './research-run-manifest.mjs'

export const commands = {
  'log show': {
    spec: { values: ['--run', '--tail', '--grep', '--context'], required: ['--run'] },
    run: ({ project, options }) =>
      showRunLog(project, options['--run'], {
        tail: integerOption(options, '--tail'),
        grep: options['--grep'],
        context: integerOption(options, '--context')
      })
  },
  'log search': {
    spec: { values: ['--run', '--limit', '--context'], positionals: 1 },
    run: ({ project, options, positionals }) => {
      if (!positionals[0]) {
        throw new HarnessError('usage', 'log search needs the text to look for')
      }
      return searchRunLogs(project, positionals[0], {
        run: options['--run'],
        limit: integerOption(options, '--limit'),
        context: integerOption(options, '--context')
      })
    }
  },
  'run digest': {
    spec: { positionals: 1 },
    run: async ({ project, positionals }) => {
      if (!positionals[0]) {
        throw new HarnessError('usage', 'run digest needs EXPERIMENT/RUN')
      }
      const run = await resolveRunReference(await realpath(project), positionals[0])
      const digest = await writeRunDigest(run)
      return { ref: run.ref, digest, file: run.paths.digest }
    }
  }
}

export const textOutput = {
  'log show': (result) => showLogText(result, digestLines),
  'log search': searchLogText,
  'run digest': (result) => digestLines(result.digest).join('\n')
}

export const usage = `
Logs (excerpts only: line numbers plus a few lines of context, capped at 12 KB)
  log show --run EXPERIMENT/RUN [--tail N] [--grep REGEX] [--context N]
                                         No options: the Run's digest (state, last metrics, error
                                         hits such as OOM/Traceback/NaN/CUDA error/Killed, SLURM
                                         state, last lines on failure) and its last 20 log lines.
                                         --tail N: the last N lines (at most 200). --grep REGEX:
                                         the newest matching lines with --context lines around
                                         each (default 2, at most 5); with --tail, that many
                                         excerpts. Lines read like grep -n: N: match, N- context
  log search QUERY [--run EXPERIMENT/RUN] [--limit N] [--context N]
                                         Look for QUERY (case-insensitive text; /like this/ is a
                                         regular expression) in the project's Run logs,
                                         newest log first; at most N excerpts (default 10, at most
                                         50) and three per Run. Logs over 32 MiB are read from
                                         their last 32 MiB
  run digest EXPERIMENT/RUN              Rebuild and print the digest (digest.json beside train.log).
                                         run exec writes it when the Run ends; use this for a Run
                                         launched elsewhere, such as a SLURM job, once it has ended
`
