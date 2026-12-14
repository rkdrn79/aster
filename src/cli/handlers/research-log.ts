import { runProcess } from '@orca/process-host'
import type { ProcessResult } from '@orca/process-host/process-spec'
import type { CommandHandler } from '../dispatch'
import { resolveBundledResearchHarnessCli } from '../bundled-research-harness'
import {
  getOptionalPositiveIntegerFlag,
  getOptionalStringFlag,
  getRequiredStringFlag
} from '../flags'
import { RuntimeClientError } from '../runtime-client'
import { writeStdoutLine } from '../stdout-line'

// Why long: a search streams every Run log of a project, which can be gigabytes.
const HARNESS_TIMEOUT_MS = 300_000

function runHarness(cli: string, args: string[], cwd: string): Promise<ProcessResult> {
  // Why this CLI's own runtime: a host may lack `node`; Electron's runs scripts with this switch.
  return runProcess({
    program: process.execPath,
    args: [cli, ...args],
    cwd,
    env: process.versions.electron ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env,
    timeoutMs: HARNESS_TIMEOUT_MS
  })
}

function optional(flag: string, value: string | number | undefined): string[] {
  return value === undefined ? [] : [`--${flag}`, String(value)]
}

/** The harness arguments of `research log show`; the harness checks the values. */
export function buildLogShowArguments(flags: Map<string, string | boolean>): string[] {
  return [
    'log',
    'show',
    '--run',
    getRequiredStringFlag(flags, 'run'),
    ...optional('project', getOptionalStringFlag(flags, 'project')),
    ...optional('tail', getOptionalPositiveIntegerFlag(flags, 'tail')),
    ...optional('grep', getOptionalStringFlag(flags, 'grep')),
    ...optional('context', getOptionalPositiveIntegerFlag(flags, 'context'))
  ]
}

/** The harness arguments of `research log search`. */
export function buildLogSearchArguments(flags: Map<string, string | boolean>): string[] {
  return [
    'log',
    'search',
    ...optional('project', getOptionalStringFlag(flags, 'project')),
    ...optional('run', getOptionalStringFlag(flags, 'run')),
    ...optional('limit', getOptionalPositiveIntegerFlag(flags, 'limit')),
    ...optional('context', getOptionalPositiveIntegerFlag(flags, 'context')),
    // Why last: the harness reads the first non-flag word as the query, and it may start with a dash.
    getRequiredStringFlag(flags, 'query')
  ]
}

async function printHarnessResult(args: string[], json: boolean, cwd: string): Promise<void> {
  const cli = resolveBundledResearchHarnessCli()
  if (!cli) {
    throw new RuntimeClientError(
      'invalid_environment',
      'This Aster CLI does not have a bundled research harness on this machine.'
    )
  }
  const run = await runHarness(cli, json ? [...args, '--json'] : args, cwd)
  if (run.timedOut) {
    throw new RuntimeClientError(
      'timeout',
      'Reading the logs took longer than 5 minutes. Narrow it with --run, --tail or --grep.'
    )
  }
  if (json) {
    const line = run.stdout.trim().split('\n').at(-1) ?? ''
    let body: { ok?: boolean; error?: { code?: string; message?: string } } & Record<
      string,
      unknown
    >
    try {
      body = JSON.parse(line)
    } catch {
      throw new RuntimeClientError(
        'invalid_environment',
        `The research harness printed no result: ${(run.stderr || run.stdout).trim().slice(0, 300)}`
      )
    }
    if (!body.ok) {
      throw new RuntimeClientError(
        body.error?.code ?? 'error',
        body.error?.message ?? 'The research harness failed.'
      )
    }
    const { ok: _ok, ...result } = body
    writeStdoutLine(JSON.stringify({ ok: true, result }))
    return
  }
  if (run.code !== 0) {
    throw new RuntimeClientError('error', (run.stderr || run.stdout).trim() || 'Log read failed.')
  }
  writeStdoutLine(run.stdout.replace(/\n$/u, ''))
}

export const RESEARCH_LOG_HANDLERS: Record<string, CommandHandler> = {
  'research log show': async ({ flags, json, cwd }) => {
    await printHarnessResult(buildLogShowArguments(flags), json, cwd)
  },
  'research log search': async ({ flags, json, cwd }) => {
    await printHarnessResult(buildLogSearchArguments(flags), json, cwd)
  }
}
