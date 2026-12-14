import type { ResearchWaitPollResult } from '../../shared/research/research-wait'
import { parseResearchWaitRequest } from '../../shared/research/research-wait'
import {
  formatResearchWaitSummary,
  researchWaitJson
} from '../../shared/research/research-wait-format'
import {
  runResearchWaitLoop,
  type ResearchWaitLoopDeps
} from '../../shared/research/research-wait-loop'
import { CLI_NAME } from '../../shared/product-brand'
import type { CommandHandler } from '../dispatch'
import { getOptionalStringFlag } from '../flags'
import { RuntimeClientError } from '../runtime-client'
import { writeStdoutLine } from '../stdout-line'

/** One poll reads every item on the host; SSH jobs can take a while to answer. */
const POLL_TIMEOUT_MS = 120_000

/** Codes a retry cannot change: a refused argument, an old runtime, a denied caller. */
const FATAL_CODES = new Set([
  'invalid_argument',
  'method_not_found',
  'runtime_access_denied',
  'incompatible_runtime'
])

function fatalPollError(error: unknown): boolean {
  return error instanceof RuntimeClientError && FATAL_CODES.has(error.code)
}

function olderRuntimeMessage(error: unknown): string | null {
  return error instanceof RuntimeClientError && error.code === 'method_not_found'
    ? `This ${CLI_NAME} runtime is older than \`research wait\`. Update it, or use \`${CLI_NAME} research watch\` instead.`
    : null
}

const realClock = {
  now: (): number => Date.now(),
  sleep: (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
}

export const RESEARCH_WAIT_HANDLERS: Record<string, CommandHandler> = {
  'research wait': async ({ client, flags, json, cwd }) => {
    let request
    try {
      request = parseResearchWaitRequest({
        job: getOptionalStringFlag(flags, 'job'),
        run: getOptionalStringFlag(flags, 'run'),
        all: flags.get('all') === true,
        any: flags.get('any') === true,
        timeout: getOptionalStringFlag(flags, 'timeout'),
        server: getOptionalStringFlag(flags, 'server'),
        project: getOptionalStringFlag(flags, 'project')
      })
    } catch (error) {
      throw new RuntimeClientError(
        'invalid_argument',
        error instanceof Error ? error.message : String(error)
      )
    }
    const deps: ResearchWaitLoopDeps = {
      ...realClock,
      isFatalPollError: fatalPollError,
      poll: async (ids) => {
        try {
          const response = await client.call<ResearchWaitPollResult>(
            'researchRun.waitPoll',
            {
              ...(request.kind === 'job' ? { jobs: ids } : { runs: ids }),
              project: request.project,
              server: request.server,
              cwd
            },
            { timeoutMs: POLL_TIMEOUT_MS }
          )
          return response.result.items
        } catch (error) {
          const older = olderRuntimeMessage(error)
          throw older ? new RuntimeClientError('method_not_found', older) : error
        }
      }
    }
    const result = await runResearchWaitLoop(request, deps)
    const input = { cliName: CLI_NAME, request, result }
    if (json) {
      writeStdoutLine(
        JSON.stringify({ ok: result.outcome !== 'error', result: researchWaitJson(input) }, null, 2)
      )
    } else if (result.outcome === 'error') {
      process.stderr.write(`${formatResearchWaitSummary(input)}\n`)
    } else {
      writeStdoutLine(formatResearchWaitSummary(input))
    }
    if (result.exitCode !== 0) {
      process.exitCode = result.exitCode
    }
  }
}
