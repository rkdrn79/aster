import { createHash } from 'node:crypto'
import { appendFile, lstat, mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { localStatePaths, researchPaths } from './research-layout.mjs'
import {
  isModelWorkCategory,
  isModelWorkProvider,
  normalizeChainTable,
  resolveModelRoute,
  routeBasis,
  validateChainsDocument
} from './research-model-chains.mjs'

export { resolveProjectRoot } from './research-catalog.mjs'

const MAX_FILE_BYTES = 256 * 1024

/** `<record tree>/routing/model-chains.json`, for the layout the project uses. */
export function modelChainsPath(project) {
  return path.join(researchPaths(project).root, 'routing', 'model-chains.json')
}

/** Where routes are logged: per-machine state, so it stays out of git. */
export function modelRouteLogPath(project) {
  return path.join(localStatePaths(project).root, 'model-routes.jsonl')
}

function relativeFile(project, target) {
  return path.relative(project, target).split(path.sep).join('/')
}

/**
 * The project's optional chain file. An absent file is fine. A file that cannot be used (too
 * large, not JSON, wrong schema, any bad entry) is ignored whole, and `problems` says why.
 */
export async function readProjectModelChains(project) {
  const target = modelChainsPath(project)
  const report = { status: 'absent', path: relativeFile(project, target), problems: [] }
  const details = await lstat(target).catch(() => null)
  if (!details) {
    return { chains: {}, report }
  }
  const invalid = (problem) => ({
    chains: {},
    report: { ...report, status: 'invalid', problems: [problem] }
  })
  if (!details.isFile() || details.isSymbolicLink()) {
    return invalid('the file must be a regular file')
  }
  if (details.size > MAX_FILE_BYTES) {
    return invalid('the file is larger than 256 KiB')
  }
  let document
  try {
    document = JSON.parse(await readFile(target, 'utf8'))
  } catch {
    return invalid('the file is not valid JSON')
  }
  const checked = validateChainsDocument(document)
  return checked.ok
    ? { chains: checked.categories, report: { ...report, status: 'ok' } }
    : { chains: {}, report: { ...report, status: 'invalid', problems: checked.problems } }
}

/** Twelve hex characters naming the chain a route came from, so a log line can be matched to a basis. */
export function basisDigest(route) {
  return createHash('sha256')
    .update(JSON.stringify(routeBasis(route)))
    .digest('hex')
    .slice(0, 12)
}

/** `resolveModelRoute` with the project file read and the digest added; user chains come from the caller. */
export async function resolveProjectModelRoute(project, input) {
  const { chains, report } = await readProjectModelChains(project)
  const userTable = normalizeChainTable(input.userChains)
  const route = resolveModelRoute({
    ...input,
    userChains: userTable.categories,
    projectChains: chains,
    projectFile: report
  })
  return { ...route, userProblems: userTable.problems, basisDigest: basisDigest(route) }
}

const MAX_LOG_TEXT = 200

function clip(value) {
  return typeof value === 'string' ? value.slice(0, MAX_LOG_TEXT) : value
}

/**
 * One line per route Aster made: who it was for, the work kind, which entry of the chain, why it
 * moved. Append-only; never read back to decide anything except by the person looking at it.
 */
export async function appendModelRoute(project, record) {
  if (!isModelWorkCategory(record.category) || !isModelWorkProvider(record.provider)) {
    return null
  }
  const line = {
    at: record.at ?? new Date().toISOString(),
    category: record.category,
    provider: record.provider,
    chosen: clip(record.chosen ?? null),
    effort: clip(record.effort ?? null),
    attempt: Number.isInteger(record.attempt) ? record.attempt : 0,
    reason: clip(record.reason ?? 'launch'),
    ...(record.fallbackOf ? { fallbackOf: clip(record.fallbackOf) } : {}),
    ...(record.session ? { session: clip(record.session) } : {}),
    ...(record.detail ? { detail: clip(record.detail) } : {}),
    ...(record.basisDigest ? { basisDigest: clip(record.basisDigest) } : {})
  }
  const target = modelRouteLogPath(project)
  await mkdir(path.dirname(target), { recursive: true })
  await appendFile(target, `${JSON.stringify(line)}\n`, 'utf8')
  return line
}

/** The last `limit` routes, newest last; a missing or unreadable log is an empty one. */
export async function readModelRoutes(project, limit = 20) {
  const text = await readFile(modelRouteLogPath(project), 'utf8').catch(() => '')
  const rows = []
  for (const line of text.split('\n')) {
    if (!line.trim()) {
      continue
    }
    try {
      rows.push(JSON.parse(line))
    } catch {
      // A torn last line from a crash is not worth failing a read for.
    }
  }
  return rows.slice(-limit)
}
