import { lstat, realpath } from 'node:fs/promises'
import path from 'node:path'
import { auditClaims, readClaimsLedger } from './research-claims.mjs'
import {
  claimStageFromFacts,
  evidenceLabel,
  exitIsCaptured,
  runFactsFromManifest,
  runStageFromFacts,
  stageAtLeast
} from './research-evidence-stages.mjs'
import { sha256OfBuffer, sha256OfFile } from './research-file-transactions.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { harnessLiveness, readRunManifest, resolveRunReference } from './research-run-manifest.mjs'

// Evidence stages (plan 4.6-1), computed from records only: run.json, the metrics file and the
// claims ledger with its audit. Never from agent text; an agent's `run finish` or its own sentence
// cannot raise a stage. The vocabulary and the stage rules are in research-evidence-stages.mjs.

const MAX_CLAIM_BASIS = 6

function hashOf(value) {
  return sha256OfBuffer(Buffer.from(JSON.stringify(value)))
}

async function fileFacts(file) {
  const details = await lstat(file).catch(() => null)
  return details?.isFile() ? { bytes: details.size, modifiedAt: details.mtime.toISOString() } : null
}

function liveFacts(manifest) {
  const liveness = harnessLiveness(manifest)
  return (
    liveness !== 'exited' &&
    (liveness === 'alive' ||
      manifest?.remote?.phase === 'running' ||
      manifest?.job?.state === 'running')
  )
}

/**
 * Reads the records once per command. `run` is `{ ref, paths }` (resolveRunReference or runPaths).
 * Claim audits are run lazily, once per claim, and only for a Run that already measured.
 */
function evidenceReader(project) {
  let ledgerRead = null
  const audits = new Map()
  const bases = new Map()
  const ledger = () =>
    (ledgerRead ??= readClaimsLedger(project).then(
      (value) => value,
      () => null
    ))
  const auditOne = (id) => {
    if (!audits.has(id)) {
      audits.set(
        id,
        auditClaims(project, { id }).then((result) => result.claims[0] ?? null)
      )
    }
    return audits.get(id)
  }

  /** The stage a Run's own records give, before any claim: planned up to measured, or a side state. */
  async function base(run, manifest) {
    if (bases.has(run.ref)) {
      return bases.get(run.ref)
    }
    const metrics = await fileFacts(run.paths.metrics)
    const facts = runFactsFromManifest(manifest, {
      alive: liveFacts(manifest),
      metricsPresent: (metrics?.bytes ?? 0) > 0
    })
    const result = { ...runStageFromFacts(facts), facts, metrics }
    bases.set(run.ref, result)
    return result
  }

  /** Claims that cite the Run, each with its audit. */
  async function citingClaims(ref) {
    const claims = ((await ledger())?.claims ?? []).filter((claim) =>
      (claim.evidence ?? []).some((item) => item.run === ref)
    )
    return Promise.all(
      claims.map(async (claim) => ({ claim, audit: await auditOne(claim.id).catch(() => null) }))
    )
  }

  async function runStage(run, manifest) {
    const lower = await base(run, manifest)
    if (lower.stage !== 'measured') {
      return { ...lower, citing: [] }
    }
    const citing = await citingClaims(run.ref)
    const verified = citing.filter(({ audit }) => audit?.status === 'verified')
    const stale = citing.filter(({ audit }) =>
      audit?.evidence?.some((item) => item.run === run.ref && item.status === 'stale')
    )
    const stage = runStageFromFacts({
      ...lower.facts,
      claims: { verified: verified.length > 0, stale: stale.length > 0, cited: citing.length > 0 }
    })
    return { ...lower, ...stage, citing, verified }
  }

  async function claimStage(audit) {
    const stated = audit.evidence.filter((item) => item.role === 'stated')
    const entries = stated.length ? stated : audit.evidence
    let linkedCount = 0
    let runsMeasured = entries.length > 0
    const runs = []
    for (const item of entries) {
      const run = await resolveRunReference(project, item.run).catch(() => null)
      if (!run) {
        runsMeasured = false
        continue
      }
      linkedCount += 1
      const manifest = await readRunManifest(run.paths).catch(() => null)
      const lower = await base(run, manifest)
      runs.push({ run, manifest, lower })
      runsMeasured &&= stageAtLeast('Run', lower.stage, 'measured')
    }
    const result = claimStageFromFacts({
      evidenceCount: audit.evidence.length,
      linkedCount,
      agreeing: entries.length > 0 && entries.every((item) => item.status === 'verified'),
      runsMeasured,
      auditPassed: audit.status === 'verified'
    })
    return { ...result, runs }
  }

  return { ledger, auditOne, base, runStage, claimStage }
}

function runExitBasis(run, execution) {
  return {
    kind: 'run_exit',
    ref: run.ref,
    hash: hashOf({
      state: execution.state,
      exitCode: execution.exitCode ?? null,
      source: execution.source ?? null,
      evidence: execution.evidence ?? null,
      observedAt: execution.observedAt ?? null
    }),
    at: execution.observedAt ?? null
  }
}

async function metricsBasis(project, run, metrics) {
  return {
    kind: 'metrics_file',
    ref: path.relative(project, run.paths.metrics).split(path.sep).join('/'),
    hash: await sha256OfFile(run.paths.metrics).catch(() => null),
    at: metrics?.modifiedAt ?? null
  }
}

function claimAuditBasis(claim, audit) {
  const at =
    claim.refreshedAt ??
    [...(claim.evidence ?? [])]
      .map((item) => item.recordedAt)
      .sort()
      .at(-1)
  return {
    kind: 'claim_audit',
    ref: `claim:${claim.id}`,
    hash: hashOf({
      status: audit.status,
      evidence: audit.evidence.map((item) => ({
        run: item.run,
        metric: item.metric,
        recordedValue: item.recordedValue,
        currentValue: item.currentValue,
        status: item.status
      }))
    }),
    at: at ?? null
  }
}

async function runAnswer(project, reader, run, manifest) {
  const result = await reader.runStage(run, manifest)
  const basis = []
  const execution = manifest?.execution
  if (
    execution &&
    exitIsCaptured(execution) &&
    ['succeeded', 'failed', 'cancelled'].includes(execution.state)
  ) {
    basis.push(runExitBasis(run, execution))
  }
  if (result.facts.metricsPresent && result.stage !== 'failed' && result.stage !== 'cancelled') {
    basis.push(await metricsBasis(project, run, result.metrics))
  }
  for (const { claim, audit } of result.verified ?? []) {
    basis.push(claimAuditBasis(claim, audit))
  }
  return {
    ref: run.ref,
    phase: 'Run',
    stage: result.stage,
    label: evidenceLabel('Run', result.stage),
    basis,
    reason: result.reason
  }
}

async function claimAnswer(project, reader, claim) {
  const audit = await reader.auditOne(claim.id)
  const result = await reader.claimStage(audit)
  const basis = [claimAuditBasis(claim, audit)]
  if (claim.createdBy === 'user') {
    basis.push({
      kind: 'human',
      ref: `claim:${claim.id}`,
      hash: hashOf({ id: claim.id, text: claim.text, createdAt: claim.createdAt }),
      at: claim.createdAt ?? null
    })
  }
  if (result.stage === 'supported' || result.stage === 'audited') {
    for (const { run, manifest, lower } of result.runs) {
      if (basis.length >= MAX_CLAIM_BASIS) {
        break
      }
      if (manifest?.execution && lower.facts.exitCaptured) {
        basis.push(runExitBasis(run, manifest.execution))
      }
      if (lower.facts.metricsPresent) {
        basis.push(await metricsBasis(project, run, lower.metrics))
      }
    }
  }
  return {
    ref: `claim:${claim.id}`,
    phase: 'Claim',
    stage: result.stage,
    label: evidenceLabel('Claim', result.stage),
    basis: basis.slice(0, MAX_CLAIM_BASIS),
    reason: result.reason
  }
}

/**
 * The evidence stage of a Run (`<experiment>/<run>`, or a bare unique Run ID) or a claim
 * (`claim:<id>`), computed from the project's records only:
 *   { ref, phase, stage, label, basis: [{ kind, ref, hash, at }], reason }
 * `kind` is `run_exit` (only when `run exec`, or the remote-run sync, captured the exit itself),
 * `metrics_file`, `claim_audit` or `human`. `stage` is a Run stage or a claim stage
 * (research-evidence-stages.mjs); a value you do not know reads as the lowest stage.
 */
export async function evidenceFor(projectPath, ref) {
  const project = await realpath(projectPath)
  if (typeof ref !== 'string' || !ref.trim()) {
    throw new HarnessError('usage', 'A Run (<experiment>/<run>) or claim:<id> is required')
  }
  const reader = evidenceReader(project)
  const target = ref.trim()
  const claimId = target.startsWith('claim:') ? target.slice('claim:'.length) : null
  if (claimId === null) {
    try {
      const run = await resolveRunReference(project, target)
      return runAnswer(project, reader, run, await readRunManifest(run.paths).catch(() => null))
    } catch (error) {
      if (error?.code !== 'run_not_found') {
        throw error
      }
    }
  }
  const id = claimId ?? target
  const claim = ((await reader.ledger())?.claims ?? []).find((item) => item.id === id)
  if (!claim) {
    throw new HarnessError('run_not_found', `Not a Run or a claim in this project: ${target}`)
  }
  return claimAnswer(project, reader, claim)
}

/**
 * Stages of many Runs at once, for lists. `entries` are `{ ref, paths, manifest }` as read by the
 * caller. Returns a Map of Run ref to stage; a Run that cannot be read is `planned`.
 */
export async function runStages(projectPath, entries) {
  const project = await realpath(projectPath)
  const reader = evidenceReader(project)
  const stages = new Map()
  for (const entry of entries) {
    const manifest =
      entry.manifest === undefined
        ? await readRunManifest(entry.paths).catch(() => null)
        : entry.manifest
    const { stage } = await reader.runStage(entry, manifest).catch(() => ({ stage: 'planned' }))
    stages.set(entry.ref, stage)
  }
  return stages
}

/** `claim audit`, with each claim's stage (`proposed` to `audited`) beside its status. */
export async function auditClaimsWithStages(projectPath, options = {}) {
  const project = await realpath(projectPath)
  const result = await auditClaims(project, options)
  const reader = evidenceReader(project)
  const claims = []
  for (const audit of result.claims) {
    const { stage } = await reader.claimStage(audit).catch(() => ({ stage: 'proposed' }))
    claims.push({ ...audit, stage })
  }
  return { ...result, claims }
}
