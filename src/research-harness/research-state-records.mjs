import path from 'node:path'
import { readClaimsLedger } from './research-claims.mjs'
import { auditClaimsWithStages, runStages } from './research-evidence.mjs'
import { derivedExperimentStatus, readExperimentBrief } from './research-experiment-brief.mjs'
import { readLedgerEntries } from './research-jsonl-ledger.mjs'
import { experimentPaths, loopLedgerPath, runPathsIn, runReference } from './research-layout.mjs'
import { runStatusSummary } from './research-run-manifest.mjs'
import { readIndexedRunManifest } from './research-run-index.mjs'
import { qualityLedgerPath } from './research-quality-ledger.mjs'

// The record reads behind the state brief: Runs, claims, decisions and watches, in brief shape.

export const TERMINAL_RUN_STATES = new Set(['succeeded', 'failed', 'cancelled'])
const DECISIONS_KEPT = 40

export function oneLine(value, limit = 200) {
  const text = String(value ?? '')
    .replace(/\s+/gu, ' ')
    .trim()
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text
}

export function clipped(value, limit) {
  const text = String(value ?? '').trim()
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text
}

export function tableCell(value) {
  return oneLine(value, 80).replace(/\|/gu, '\\|')
}

export function timeKey(value) {
  const parsed = Date.parse(value ?? '')
  return Number.isFinite(parsed) ? parsed : 0
}

/** Runs per Experiment the brief names one by one; the rest are counted by state. */
export const BRIEF_RUNS_PER_EXPERIMENT = 30

/**
 * Every Run of `group` with its state from run.json (through the Run index when there is one),
 * and the records its evidence stage is computed from in `evidence`.
 */
async function runRows(project, group) {
  const rows = []
  const evidence = new Map()
  const runsFolder = experimentPaths(project, group.slug).runs
  for (const entry of group.runs ?? []) {
    const paths = runPathsIn(runsFolder, entry.id)
    let manifest = null
    try {
      manifest = await readIndexedRunManifest(project, paths)
    } catch {
      manifest = null
    }
    const summary = runStatusSummary(manifest)
    const job = manifest?.job ?? manifest?.launch?.job ?? null
    rows.push({
      ref: runReference(group.slug, entry.id),
      id: entry.id,
      name: entry.name ?? entry.id,
      state: summary.state,
      exitCode: summary.exitCode,
      startedAt: summary.startedAt,
      finishedAt: summary.finishedAt,
      recordedOn: summary.recordedOn ?? null,
      job: job?.jobId
        ? { scheduler: job.scheduler ?? 'slurm', jobId: job.jobId, host: job.host ?? null }
        : null
    })
    evidence.set(rows.at(-1), { ref: rows.at(-1).ref, paths, manifest })
  }
  return { rows, evidence }
}

/** The running Runs, then the latest others, up to `limit`, in catalog order. */
function recentRows(rows, limit) {
  if (rows.length <= limit) {
    return rows
  }
  const ranked = rows
    .map((row, order) => ({ row, order }))
    .sort(
      (left, right) =>
        Number(right.row.state === 'running') - Number(left.row.state === 'running') ||
        timeKey(right.row.finishedAt ?? right.row.startedAt) -
          timeKey(left.row.finishedAt ?? left.row.startedAt) ||
        right.order - left.order
    )
    .slice(0, limit)
  return ranked.sort((left, right) => left.order - right.order).map((item) => item.row)
}

function stateCounts(rows) {
  const counts = {}
  for (const row of rows) {
    counts[row.state] = (counts[row.state] ?? 0) + 1
  }
  return counts
}

/**
 * The Runs of one Experiment in brief shape: at most `limit` (running first, then the latest),
 * each with its evidence stage unless `stages` is false; `count`, `states` and `allStates` cover
 * every Run.
 */
export async function experimentRuns(project, group, { limit = Infinity, stages = true } = {}) {
  const { rows, evidence } = await runRows(project, group)
  const kept = recentRows(rows, limit)
  // The evidence stage of each Run (plan 4.6-1), computed from the same records.
  const stageOf = stages
    ? await runStages(
        project,
        kept.map((row) => evidence.get(row))
      )
    : new Map()
  const runs = kept.map((row) =>
    stages ? { ...row, stage: stageOf.get(row.ref) ?? 'planned' } : row
  )
  return {
    runs,
    count: rows.length,
    states: stateCounts(rows),
    allStates: rows.map((row) => row.state)
  }
}

/**
 * Each Experiment with its counts and its latest Runs (`runsPerExperiment`, by default
 * BRIEF_RUNS_PER_EXPERIMENT); `runCount` and `states` cover every Run.
 */
export async function readExperiments(
  project,
  catalog,
  { runsPerExperiment = BRIEF_RUNS_PER_EXPERIMENT, stages = true } = {}
) {
  const experiments = []
  for (const group of catalog.experiments ?? []) {
    const read = await experimentRuns(project, group, { limit: runsPerExperiment, stages })
    const brief = await readExperimentBrief(project, group.slug).catch(() => null)
    const status = derivedExperimentStatus(brief, read.allStates)
    experiments.push({
      slug: group.slug,
      name: group.name ?? group.slug,
      status: status.status,
      question: brief?.question ? oneLine(brief.question, 160) : null,
      runCount: read.count,
      states: read.states,
      runsLeftOut: read.count - read.runs.length,
      runs: read.runs
    })
  }
  return experiments
}

export async function readClaims(project) {
  const audit = await auditClaimsWithStages(project).catch(() => null)
  if (!audit?.exists) {
    return { exists: false, summary: null, rows: [] }
  }
  const ledger = await readClaimsLedger(project).catch(() => null)
  const createdAt = new Map((ledger?.claims ?? []).map((claim) => [claim.id, claim.createdAt]))
  return {
    exists: true,
    summary: audit.summary,
    rows: audit.claims.map((claim, index) => {
      const stated = claim.evidence.find((item) => item.role === 'stated') ?? claim.evidence[0]
      return {
        id: claim.id,
        text: oneLine(claim.text, 160),
        value: stated ? (stated.formatted ?? String(stated.recordedValue ?? '')) : null,
        source: stated
          ? `${stated.run} ${stated.split ? `${stated.split}/` : ''}${stated.metric}`
          : null,
        status: claim.status,
        stage: claim.stage,
        createdAt: createdAt.get(claim.id) ?? null,
        order: index
      }
    })
  }
}

export async function readDecisions(project, experiments) {
  const decisions = []
  for (const experiment of experiments) {
    const loop = await readLedgerEntries(loopLedgerPath(project, experiment.slug)).catch(() => [])
    for (const entry of loop) {
      if (entry?.kind === 'decision') {
        decisions.push({
          at: entry.at ?? null,
          experiment: experiment.slug,
          kind: 'loop',
          id: entry.id,
          text: oneLine(entry.text, 220)
        })
      }
    }
    const proposals = await readLedgerEntries(
      path.join(experimentPaths(project, experiment.slug).experiment, 'proposals.jsonl')
    ).catch(() => [])
    const titles = new Map(
      proposals
        .filter((entry) => entry?.type === 'proposal')
        .map((entry) => [entry.id, entry.title])
    )
    for (const entry of proposals) {
      if (entry?.type === 'decision' && titles.has(entry.target)) {
        decisions.push({
          at: entry.at ?? null,
          experiment: experiment.slug,
          kind: 'proposal',
          id: entry.target,
          text: oneLine(
            `${entry.decision} by ${entry.by ?? 'unknown'}: ${titles.get(entry.target)}${
              entry.note ? ` (${entry.note})` : ''
            }`,
            220
          )
        })
      }
    }
    const quality = await readLedgerEntries(qualityLedgerPath(project, experiment.slug)).catch(
      () => []
    )
    for (const entry of quality) {
      if (entry?.type === 'status' && entry.status !== 'open') {
        decisions.push({
          at: entry.at ?? null,
          experiment: experiment.slug,
          kind: 'review',
          id: entry.target,
          text: oneLine(
            `finding ${entry.target} ${entry.status}${entry.note ? `: ${entry.note}` : ''}`,
            220
          )
        })
      }
    }
  }
  return decisions
    .sort((left, right) => timeKey(left.at) - timeKey(right.at))
    .slice(-DECISIONS_KEPT)
}

export function projectWatches(project, watches) {
  if (!Array.isArray(watches)) {
    return null
  }
  const inside = (target) => {
    if (typeof target !== 'string' || !target) {
      return false
    }
    const relative = path.relative(project, path.resolve(target))
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
  }
  return watches
    .filter((watch) => watch && watch.state === 'active')
    .filter((watch) => watch.targetId || inside(watch.projectPath))
    .map((watch) => ({
      id: String(watch.id ?? ''),
      target: oneLine(watch.run ?? '', 80),
      host: oneLine(watch.host ?? 'local', 60),
      conditions: Array.isArray(watch.conditions) ? watch.conditions.map(String) : [],
      owner: watch.owner ? oneLine(watch.owner, 80) : null,
      createdAt: watch.createdAt ?? null
    }))
}
