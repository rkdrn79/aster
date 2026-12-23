import { spawnProcess } from '@orca/process-host'
import type { ResearchRunWatchSummary } from '../../shared/research/research-run-agent-status'
import type { CommandHandler, HandlerContext } from '../dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../flags'
import { RuntimeClientError } from '../runtime-client'
import { resolveBundledResearchHarnessCli } from '../bundled-research-harness'

// Why short: the watch list only enriches the brief; a closed app must not stall it.
const WATCH_LIST_TIMEOUT_MS = 3_000

/** The app's active watches, when it answers; the harness cannot read them itself. */
async function readWatches(ctx: HandlerContext): Promise<ResearchRunWatchSummary[] | null> {
  try {
    const response = await ctx.client.call<{ watches: ResearchRunWatchSummary[] }>(
      'researchRun.watchList',
      {},
      { timeoutMs: WATCH_LIST_TIMEOUT_MS }
    )
    return Array.isArray(response.result.watches) ? response.result.watches : null
  } catch {
    return null
  }
}

// `--name=value`, so a value that starts with `--` still reaches the harness as a value.
export function stringFlag(flags: HandlerContext['flags'], name: string): string[] {
  const value = getOptionalStringFlag(flags, name)
  return value === undefined ? [] : [`--${name}=${value}`]
}

/** Runs this CLI's bundled harness with the args, mirroring its output and exit code. */
export function runHarness(
  args: string[],
  cwd: string,
  stdin: string | null,
  cli = resolveBundledResearchHarnessCli()
): Promise<number> {
  if (!cli) {
    throw new RuntimeClientError(
      'invalid_environment',
      'This Aster CLI does not have a bundled research harness on this machine.'
    )
  }
  // Why: under Electron this CLI's own binary runs the harness as Node.
  const env = process.versions.electron
    ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    : process.env
  return new Promise((resolve, reject) => {
    const child = spawnProcess({
      program: process.execPath,
      args: [cli, ...args],
      cwd,
      env,
      stdio: [stdin === null ? 'ignore' : 'pipe', 'inherit', 'inherit']
    })
    // Why: whoever ends this CLI (a hook that gave up, a closed terminal) must end the harness
    // too; left alone it ran on as an orphan at full CPU.
    const forward = (signal: NodeJS.Signals): void => {
      child.kill(signal)
    }
    const signals: NodeJS.Signals[] = ['SIGTERM', 'SIGINT', 'SIGHUP']
    for (const signal of signals) {
      process.on(signal, forward)
    }
    const stopForwarding = (): void => {
      for (const signal of signals) {
        process.off(signal, forward)
      }
    }
    child.on('error', (error) => {
      stopForwarding()
      reject(error)
    })
    child.on('close', (code) => {
      stopForwarding()
      resolve(code ?? 1)
    })
    if (stdin !== null) {
      child.stdin?.end(stdin)
    }
  })
}

export const RESEARCH_STATE_HANDLERS: Record<string, CommandHandler> = {
  'research state brief': async (ctx) => {
    const { flags, cwd, json } = ctx
    const watches = await readWatches(ctx)
    const args = [
      'state',
      'brief',
      ...stringFlag(flags, 'project'),
      ...stringFlag(flags, 'session'),
      ...stringFlag(flags, 'max-chars'),
      ...(flags.get('code-facts-only') === true ? ['--code-facts-only'] : []),
      ...(watches ? ['--watches', '-'] : []),
      ...(json ? ['--json'] : [])
    ]
    process.exitCode = await runHarness(args, cwd, watches ? JSON.stringify(watches) : null)
  },
  'research evidence': async ({ flags, cwd, json }) => {
    const args = [
      'evidence',
      ...stringFlag(flags, 'project'),
      ...(json ? ['--json'] : []),
      getRequiredStringFlag(flags, 'ref')
    ]
    process.exitCode = await runHarness(args, cwd, null)
  },
  'research state note': async ({ flags, cwd, json }) => {
    const clear = flags.get('clear') === true
    const text = getOptionalStringFlag(flags, 'text')
    if (clear === (text !== undefined)) {
      throw new RuntimeClientError('invalid_argument', 'Pass exactly one of --text or --clear.')
    }
    const args = [
      'state',
      'note',
      `--section=${getRequiredStringFlag(flags, 'section')}`,
      ...(clear ? ['--clear'] : [`--text=${text ?? ''}`]),
      ...stringFlag(flags, 'project'),
      ...(json ? ['--json'] : [])
    ]
    process.exitCode = await runHarness(args, cwd, null)
  }
}
