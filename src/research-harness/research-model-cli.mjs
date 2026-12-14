import { readFile } from 'node:fs/promises'
import { integerOption } from './research-cli-arguments.mjs'
import { HarnessError } from './research-harness-error.mjs'
import {
  MODEL_WORK_CATEGORIES,
  MODEL_WORK_PROVIDERS,
  isModelWorkCategory,
  isModelWorkProvider
} from './research-model-chains.mjs'
import { readModelRoutes, resolveProjectModelRoute } from './research-model-chains-file.mjs'

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** `--user-chains FILE|-`: the person's chains from Aster's settings, which the harness cannot read itself. */
async function userChainsOption(options) {
  const source = options['--user-chains']
  if (source === undefined) {
    return undefined
  }
  try {
    const parsed = JSON.parse(source === '-' ? await readStdin() : await readFile(source, 'utf8'))
    return parsed?.categories ?? parsed
  } catch (error) {
    throw new HarnessError(
      'invalid_argument',
      `--user-chains must name a JSON file: ${error.message}`
    )
  }
}

export const commands = {
  'model resolve': {
    spec: {
      values: ['--category', '--provider', '--attempt', '--effort', '--user-chains'],
      required: ['--category', '--provider']
    },
    run: async ({ project, options }) => {
      const category = options['--category']
      const provider = options['--provider']
      if (!isModelWorkCategory(category)) {
        throw new HarnessError(
          'invalid_argument',
          `--category must be one of: ${MODEL_WORK_CATEGORIES.join(', ')}`
        )
      }
      if (!isModelWorkProvider(provider)) {
        throw new HarnessError(
          'invalid_argument',
          `--provider must be one of: ${MODEL_WORK_PROVIDERS.join(', ')}`
        )
      }
      const attempt = integerOption(options, '--attempt') ?? 0
      if (attempt < 0) {
        throw new HarnessError('invalid_argument', '--attempt must be 0 or more')
      }
      const route = await resolveProjectModelRoute(project, {
        category,
        provider,
        attempt,
        effort: options['--effort'],
        userChains: await userChainsOption(options)
      })
      return route
    },
    failed: (route) => route.exhausted
  },
  'model log': {
    spec: { values: ['--limit'] },
    run: async ({ project, options }) => ({
      routes: await readModelRoutes(project, integerOption(options, '--limit') ?? 20)
    })
  }
}

export function describeRoute(route) {
  if (route.exhausted) {
    return `No model left for ${route.category} on ${route.provider}: all ${String(route.chainLength)} chain entries were used (attempt ${String(route.attempt)}).`
  }
  const lines = [
    `${route.model}${route.effort ? ` (effort ${route.effort})` : ''}  for ${route.category} on ${route.provider}, attempt ${String(route.attempt)} of ${String(route.chainLength)} (${route.source} chain)`
  ]
  if (route.fallbackOf) {
    lines.push(`  fallback of ${route.fallbackOf}`)
  }
  if (route.effortChange) {
    lines.push(
      `  effort ${route.effortChange.from} became ${route.effortChange.to ?? 'none'}: ${route.effortChange.reason}`
    )
  }
  if (route.projectFile?.status === 'invalid') {
    lines.push(`  ${route.projectFile.path} was ignored: ${route.projectFile.problems.join('; ')}`)
  }
  lines.push(`  basis ${route.basisDigest}`)
  return lines.join('\n')
}

export function describeRoutes(routes) {
  return routes.length === 0
    ? 'No routes logged yet.'
    : routes
        .map(
          (row) =>
            `${row.at}  ${row.category}  ${row.provider}  ${row.chosen ?? '-'}  attempt ${String(row.attempt)}  ${row.reason}${row.fallbackOf ? ` (after ${row.fallbackOf})` : ''}`
        )
        .join('\n')
}

export const textOutput = {
  'model resolve': describeRoute,
  'model log': ({ routes }) => describeRoutes(routes)
}

export const usage = `
Model by work (which model a worker gets for a kind of work)
  model resolve --category CATEGORY --provider claude|codex|gemini [--attempt N] [--effort E]
                [--user-chains FILE|-]
                                         The model and effort for one kind of work, and what comes next
                                         when the provider refuses it: attempt 0 is the first choice,
                                         1 the next chain entry. Chains: Aster settings (--user-chains),
                                         then the project's routing/model-chains.json, which replaces
                                         them per category and provider. An unusable file is ignored
                                         and reported. Exit 1 when the chain is used up.
                                         Categories: ${MODEL_WORK_CATEGORIES.join(', ')}
  model log [--limit N]                  The routes Aster logged for this project (what ran, and why it moved)
`
