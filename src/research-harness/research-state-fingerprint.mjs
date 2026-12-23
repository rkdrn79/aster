import { createHash } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { readCatalogView } from './research-catalog.mjs'
import { readClaimsLedger } from './research-claims.mjs'
import { readLedgerEntries } from './research-jsonl-ledger.mjs'
import { experimentPaths, loopLedgerPath } from './research-layout.mjs'
import { qualityLedgerPath } from './research-quality-ledger.mjs'
import { experimentRuns, TERMINAL_RUN_STATES } from './research-state-records.mjs'

/**
 * What a task boundary changes: Run states, claim IDs, proposal decisions, review decisions and
 * loop decisions. Cheap enough to read at every turn end; compare two with `researchStateChanges`.
 */
export async function researchStateFingerprint(projectPath) {
  const project = await realpath(projectPath)
  const catalog = await readCatalogView(project)
  const runs = {}
  const proposals = {}
  let reviews = 0
  let decisions = 0
  for (const group of catalog.experiments ?? []) {
    // Why no stages: the fingerprint keeps states only, and stages cost a stat per Run.
    for (const run of (await experimentRuns(project, group, { stages: false })).runs) {
      runs[run.ref] = run.state
    }
    const proposalEntries = await readLedgerEntries(
      path.join(experimentPaths(project, group.slug).experiment, 'proposals.jsonl')
    ).catch(() => [])
    for (const entry of proposalEntries) {
      if (entry?.type === 'decision') {
        proposals[`${group.slug}/${entry.target}`] = entry.decision
      }
    }
    const quality = await readLedgerEntries(qualityLedgerPath(project, group.slug)).catch(() => [])
    reviews += quality.filter((entry) => entry?.type === 'status').length
    const loop = await readLedgerEntries(loopLedgerPath(project, group.slug)).catch(() => [])
    decisions += loop.filter((entry) => entry?.kind === 'decision').length
  }
  const ledger = await readClaimsLedger(project).catch(() => null)
  const claims = (ledger?.claims ?? []).map((claim) => claim.id).sort()
  const parts = { runs, claims, proposals, reviews, decisions }
  return {
    digest: createHash('sha256').update(JSON.stringify(parts)).digest('hex'),
    parts
  }
}

/** The task boundaries between two fingerprints, in words; empty when none passed. */
export function researchStateChanges(before, after) {
  if (!before || !after || before.digest === after.digest) {
    return []
  }
  const changes = []
  for (const [ref, state] of Object.entries(after.parts.runs)) {
    const prior = before.parts.runs[ref]
    if (prior === undefined) {
      changes.push(`Run ${ref} launched`)
    } else if (prior !== state && TERMINAL_RUN_STATES.has(state)) {
      changes.push(`Run ${ref} ${state}`)
    } else if (prior !== state && state === 'running') {
      changes.push(`Run ${ref} started`)
    }
  }
  const knownClaims = new Set(before.parts.claims)
  for (const id of after.parts.claims) {
    if (!knownClaims.has(id)) {
      changes.push(`claim ${id} added`)
    }
  }
  for (const [id, decision] of Object.entries(after.parts.proposals)) {
    if (before.parts.proposals[id] !== decision) {
      changes.push(`proposal ${id} ${decision}`)
    }
  }
  if (after.parts.reviews > before.parts.reviews) {
    changes.push('review decided')
  }
  if (after.parts.decisions > before.parts.decisions) {
    changes.push('loop decision recorded')
  }
  return changes
}
