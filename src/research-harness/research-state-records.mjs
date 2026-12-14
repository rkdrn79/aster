import path from 'node:path'
import { readClaimsLedger } from './research-claims.mjs'
import { auditClaimsWithStages, runStages } from './research-evidence.mjs'
import { derivedExperimentStatus, readExperimentBrief } from './research-experiment-brief.mjs'
import { readLedgerEntries } from './research-jsonl-ledger.mjs'
import { experimentPaths, loopLedgerPath, runPaths, runReference } from './research-layout.mjs'
import { readRunManifest, runStatusSummary } from './research-run-manifest.mjs'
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

export async function experimentRuns(project, group) {
  const runs = []
  const entries = []
  for (const entry of group.runs ?? []) {
    let manifest = null
    try {
      manifest = await readRunManifest(runPaths(project, group.slug, entry.id))
    } catch {
      manifest = null
    }
    const summary = runStatusSummary(manifest)
    const job = manifest?.job ?? manifest?.launch?.job ?? null
    entries.push({
      ref: runReference(group.slug, entry.id),
      paths: runPaths(project, group.slug, entry.id),
      manifest
    })
    runs.push({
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
  }
  // The evidence stage of each Run (plan 4.6-1), computed from the same records.
  const stages = await runStages(project, entries)
  return runs.map((run) => ({ ...run, stage: stages.get(run.ref) ?? 'planned' }))
}

export async function readExperiments(project, catalog) {
  const experiments = []
  for (const group of catalog.experiments ?? []) {
    const runs = await experimentRuns(project, group)
    const brief = await readExperimentBrief(project, group.slug).catch(() => null)
    const status = derivedExperimentStatus(
      brief,
      runs.map((run) => run.state)
    )
    experiments.push({
      slug: group.slug,
      name: group.name ?? group.slug,
      status: status.status,
      question: brief?.question ? oneLine(brief.question, 160) : null,
      runs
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
