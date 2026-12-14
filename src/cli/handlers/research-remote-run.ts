import { readFile } from 'node:fs/promises'
import type { CommandHandler } from '../dispatch'
import { getRequiredStringFlag } from '../flags'
import { printResult } from '../format'
import { RuntimeClientError } from '../runtime-client'
import { CLI_NAME } from '../../shared/product-brand'

/** A plan reads several servers; a launch re-plans before it accepts. */
const REMOTE_RUN_TIMEOUT_MS = 10 * 60_000

async function readRequest(flags: Map<string, string | boolean>): Promise<unknown> {
  const path = getRequiredStringFlag(flags, 'request-file')
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    throw new RuntimeClientError(
      'invalid_argument',
      `Could not read the request file ${path}: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

function olderServer(error: unknown): unknown {
  return error instanceof RuntimeClientError && error.code === 'method_not_found'
    ? new RuntimeClientError(
        'method_not_found',
        `This ${CLI_NAME} runtime is older than Runs on another server. Update it first.`
      )
    : error
}

export const RESEARCH_REMOTE_RUN_HANDLERS: Record<string, CommandHandler> = {
  'research remote-run plan': async ({ client, flags, json }) => {
    const request = await readRequest(flags)
    const result = await client
      .call('researchRemote.plan', request, { timeoutMs: REMOTE_RUN_TIMEOUT_MS })
      .catch((error: unknown) => {
        throw olderServer(error)
      })
    printResult(result, json, (value) => JSON.stringify(value, null, 2))
  },
  'research remote-run launch': async ({ client, flags, json }) => {
    const request = await readRequest(flags)
    const result = await client
      .call('researchRemote.launch', request, { timeoutMs: REMOTE_RUN_TIMEOUT_MS })
      .catch((error: unknown) => {
        throw olderServer(error)
      })
    printResult(result, json, (value) => JSON.stringify(value, null, 2))
  },
  'research remote-run cancel': async ({ client, flags, json }) => {
    const request = await readRequest(flags)
    const result = await client
      .call('researchRemote.cancel', request, { timeoutMs: REMOTE_RUN_TIMEOUT_MS })
      .catch((error: unknown) => {
        throw olderServer(error)
      })
    printResult(result, json, (value) => JSON.stringify(value, null, 2))
  }
}
