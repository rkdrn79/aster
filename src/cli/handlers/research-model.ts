import type { CommandHandler, HandlerContext } from '../dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../flags'
import { RuntimeClientError } from '../runtime-client'
import { writeStdoutLine } from '../stdout-line'
import {
  MODEL_WORK_CATEGORIES,
  MODEL_WORK_PROVIDERS,
  isModelWorkCategory,
  isModelWorkProvider
} from '../../shared/model-work-categories'

// Why short: the settings only add the person's own chains; a closed app must not stall the answer.
const SETTINGS_TIMEOUT_MS = 3_000

/** The person's chains from the app's settings, when it answers; a host without them uses defaults. */
async function readUserChains(ctx: HandlerContext): Promise<unknown> {
  try {
    const response = await ctx.client.call<{ categories?: unknown }>(
      'researchModel.userChains',
      undefined,
      { timeoutMs: SETTINGS_TIMEOUT_MS }
    )
    return response.result.categories
  } catch {
    return undefined
  }
}

function integerFlag(flags: HandlerContext['flags'], name: string, fallback: number): number {
  const value = getOptionalStringFlag(flags, name)
  if (value === undefined) {
    return fallback
  }
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new RuntimeClientError('invalid_argument', `--${name} must be 0 or more.`)
  }
  return parsed
}

export const RESEARCH_MODEL_HANDLERS: Record<string, CommandHandler> = {
  'research model resolve': async (ctx) => {
    const { flags, cwd, json } = ctx
    const category = getRequiredStringFlag(flags, 'category')
    const provider = getRequiredStringFlag(flags, 'provider')
    if (!isModelWorkCategory(category)) {
      throw new RuntimeClientError(
        'invalid_argument',
        `--category must be one of: ${MODEL_WORK_CATEGORIES.join(', ')}.`
      )
    }
    if (!isModelWorkProvider(provider)) {
      throw new RuntimeClientError(
        'invalid_argument',
        `--provider must be one of: ${MODEL_WORK_PROVIDERS.join(', ')}.`
      )
    }
    const { resolveProjectModelRoute, resolveProjectRoot } =
      await import('../../research-harness/research-model-chains-file.mjs')
    const { describeRoute } = await import('../../research-harness/research-model-cli.mjs')
    const route = await resolveProjectModelRoute(
      await resolveProjectRoot(getOptionalStringFlag(flags, 'project'), cwd),
      {
        category,
        provider,
        attempt: integerFlag(flags, 'attempt', 0),
        effort: getOptionalStringFlag(flags, 'effort') ?? null,
        userChains: await readUserChains(ctx)
      }
    )
    writeStdoutLine(json ? JSON.stringify({ ok: true, ...route }, null, 2) : describeRoute(route))
    if (route.exhausted) {
      process.exitCode = 1
    }
  },
  'research model log': async ({ flags, cwd, json }) => {
    const { readModelRoutes, resolveProjectRoot } =
      await import('../../research-harness/research-model-chains-file.mjs')
    const { describeRoutes } = await import('../../research-harness/research-model-cli.mjs')
    const routes = await readModelRoutes(
      await resolveProjectRoot(getOptionalStringFlag(flags, 'project'), cwd),
      integerFlag(flags, 'limit', 20)
    )
    writeStdoutLine(json ? JSON.stringify({ ok: true, routes }, null, 2) : describeRoutes(routes))
  }
}
