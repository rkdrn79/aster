import { realpath } from 'node:fs/promises'
import { readCatalogView } from './research-catalog.mjs'
import { buildIndex, isStrongMatch, rankIndex } from './research-memory-bm25.mjs'
import { scopeLabel } from './research-memory-model.mjs'
import { listMemory } from './research-memory-read.mjs'

// The recall pack: what a fresh session is told of the project's reviewed memory, in a token budget.
// Order: pinned, then the active Experiment, then relevance to the person's last request.

export const RECALL_BUDGET_TOKENS = 900
const MAX_OMITTED_LISTED = 10
const TYPE_RANK = {
  decision: 0,
  claim: 1,
  'dead-end': 2,
  lesson: 3,
  'server-fact': 4,
  assumption: 5
}

/** A cheap token estimate: four ASCII characters or about one and a half others per token. */
export function estimateTokens(text) {
  let ascii = 0
  let other = 0
  for (const character of text) {
    if (character.charCodeAt(0) < 128) {
      ascii += 1
    } else {
      other += 1
    }
  }
  return Math.ceil(ascii / 4 + other / 1.5)
}

/** The Experiments being worked on: those with a running Run, else the one with the newest Run. */
export function activeExperimentSlugs(experiments) {
  const running = experiments
    .filter((experiment) => experiment.runs.some((run) => run.state === 'running'))
    .map((experiment) => experiment.slug)
  if (running.length) {
    return running
  }
  const stamp = (experiment) =>
    Math.max(0, ...experiment.runs.map((run) => Date.parse(run.startedAt ?? '') || 0))
  const newest = experiments
    .filter((experiment) => stamp(experiment) > 0)
    .sort((a, b) => stamp(b) - stamp(a))[0]
  return newest ? [newest.slug] : []
}

function tierOf(record, active) {
  if (record.pinned) {
    return 0
  }
  const { kind, ref } = record.scope
  if (
    (kind === 'experiment' && active.has(ref)) ||
    (kind === 'run' && active.has(ref?.split('/')[0]))
  ) {
    return 1
  }
  return 2
}

function itemLine(record, lifecycle) {
  const labels = [record.type, ...(record.pinned ? ['pinned'] : []), scopeLabel(record.scope)]
  if (lifecycle === 'stale') {
    labels.push('stale, confirm before relying on it')
  }
  return `- ${labels.join(' · ')}: ${record.summary} (${record.id})`
}

function describeItem(record, lifecycle, tier, hit, tokens) {
  return {
    id: record.id,
    type: record.type,
    summary: record.summary,
    scope: record.scope,
    pinned: record.pinned,
    lifecycle,
    tier,
    score: hit?.score ?? 0,
    tokens
  }
}

async function activeFor(project, records, given) {
  if (given) {
    return new Set(given)
  }
  if (
    !records.some((record) => record.scope.kind === 'experiment' || record.scope.kind === 'run')
  ) {
    return new Set()
  }
  try {
    const { readExperiments } = await import('./research-state-records.mjs')
    return new Set(
      activeExperimentSlugs(
        await readExperiments(project, await readCatalogView(project), {
          runsPerExperiment: Infinity,
          stages: false
        })
      )
    )
  } catch {
    return new Set()
  }
}

/**
 * Ranks the approved records and fills `budget` tokens in rank order; what does not fit is listed
 * as omitted. `strong` keeps only records the `query` matches closely, for a hint between turns.
 */
export async function recallMemory(
  projectPath,
  {
    budget = RECALL_BUDGET_TOKENS,
    query = '',
    activeExperiments = null,
    strong = false,
    limit = null,
    exclude = [],
    now = new Date()
  } = {}
) {
  const project = await realpath(projectPath)
  const { records, counts } = await listMemory(project, { view: 'approved', now })
  const active = await activeFor(project, records, activeExperiments)
  const skip = new Set(exclude)
  const index = buildIndex(
    records.map((record) => ({
      id: record.id,
      fields: {
        summary: record.summary,
        tags: record.tags.join(' '),
        scope: `${record.type} ${record.scope.kind} ${record.scope.ref ?? ''}`
      }
    }))
  )
  const hits = new Map(rankIndex(index, query).map((hit) => [hit.id, hit]))
  const ranked = records
    .filter(
      (record) =>
        !skip.has(record.id) &&
        (!strong || (hits.has(record.id) && isStrongMatch(hits.get(record.id))))
    )
    .map((record) => ({
      record,
      hit: hits.get(record.id) ?? null,
      tier: strong ? 2 : tierOf(record, active),
      stale: record.lifecycle === 'stale' ? 1 : 0
    }))
    .sort(
      (left, right) =>
        left.tier - right.tier ||
        left.stale - right.stale ||
        (right.hit?.score ?? 0) - (left.hit?.score ?? 0) ||
        TYPE_RANK[left.record.type] - TYPE_RANK[right.record.type] ||
        Date.parse(right.record.updatedAt) - Date.parse(left.record.updatedAt) ||
        left.record.id.localeCompare(right.record.id)
    )
  const items = []
  const omitted = []
  const lines = []
  let tokens = 0
  for (const { record, hit, tier } of ranked) {
    const line = itemLine(record, record.lifecycle)
    const cost = estimateTokens(line) + 1
    if ((limit !== null && items.length >= limit) || tokens + cost > budget) {
      omitted.push({ id: record.id, type: record.type, tokens: cost })
      continue
    }
    tokens += cost
    lines.push(line)
    items.push(describeItem(record, record.lifecycle, tier, hit, cost))
  }
  return {
    budget,
    tokens,
    query: query || null,
    pending: counts.pending,
    deferred: counts.deferred,
    total: records.length,
    items,
    omitted,
    lines,
    omittedLine: omittedLine(omitted)
  }
}

function omittedLine(omitted) {
  if (omitted.length === 0) {
    return null
  }
  const shown = omitted.slice(0, MAX_OMITTED_LISTED).map((item) => `${item.id} ${item.type}`)
  const rest = omitted.length - shown.length
  return `- Omitted for space (${omitted.length}): ${shown.join(', ')}${rest > 0 ? `, and ${rest} more` : ''}. Read one with \`aster research memory show --id <id>\`, or recall with a bigger \`--budget\`.`
}

/** The brief's Memory section body, or null when there is nothing to say. */
export function recallBriefLines(pack) {
  if (pack.total === 0 && pack.pending === 0 && pack.deferred === 0) {
    return null
  }
  const lines = [
    'Reviewed by the person. Pinned and current-Experiment items come first; stale ones need a check.'
  ]
  lines.push(...(pack.lines.length ? pack.lines : ['- Nothing approved yet.']))
  if (pack.omittedLine) {
    lines.push(pack.omittedLine)
  }
  const waiting = pack.pending + pack.deferred
  if (waiting > 0) {
    lines.push(
      `- Waiting for the person's review, not recalled yet: ${waiting} candidate${waiting === 1 ? '' : 's'} (\`aster research memory list --state pending\`).`
    )
  }
  return lines
}
