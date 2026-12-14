// Evidence stages (plan 4.6-1): what a person reads next to a Run or a claim, and what Aster
// actually knows about it. Ported as an idea, with its rules and test vectors, from oh-my-hermes
// (MIT, (c) 2026 oh-my-hermes contributors) `src/evidence/labels.py` and
// `tests/test_evidence_labels_policy.py`, plus the Hermes Agent (MIT, (c) 2025 Nous Research)
// `agent/verification_stop.py` rule that an exit counts only when the launcher saw it itself.
//
// Two axes, never welded: a phase noun (`Run`, `Claim`, ...) and a stage (`reported`, `audited`, ...).
// Phase words are nouns, never gerunds: "Run" cannot be scanned as "someone is running this now".
// Unknown stage values fail closed to the lowest stage, so an unrecognized value never reads as
// work that happened.
//
// Pure on purpose: no node:* imports, no clock, no files. The renderer, the main process, orcad
// and the harness CLI import this one file; `src/shared/research-evidence-stages.ts` re-exports it.
// Reading the records lives in research-evidence.mjs.

export const EVIDENCE_STAGES_SCHEMA = 'aster_evidence_stages/v1'

/** Between the two axes. U+00B7 rather than a dash, which tables already use between fields. */
export const EVIDENCE_SEPARATOR = ' · '

/** Nouns, never gerunds. */
export const EVIDENCE_PHASES = Object.freeze(['Run', 'Claim', 'Figure', 'Plan', 'Analysis'])

/** Lowest first. A Run climbs this ladder only as far as its records prove. */
export const RUN_STAGE_LADDER = Object.freeze([
  'planned',
  'launched',
  'running',
  'reported',
  'measured',
  'verified'
])
/** Off the ladder: why a Run is not climbing. They never claim success. */
export const RUN_SIDE_STATES = Object.freeze(['failed', 'blocked', 'cancelled', 'stale'])
export const RUN_STAGES = Object.freeze([...RUN_STAGE_LADDER, ...RUN_SIDE_STATES])

export const CLAIM_STAGES = Object.freeze(['proposed', 'linked', 'supported', 'audited'])

// Figures, plans and analyses have no ladder of their own yet; they share the claim one, so a
// chip on them reads the same way ("proposed" up to "audited").
const STAGES_BY_PHASE = Object.freeze({
  Run: RUN_STAGES,
  Claim: CLAIM_STAGES,
  Figure: CLAIM_STAGES,
  Plan: CLAIM_STAGES,
  Analysis: CLAIM_STAGES
})

/** Where a Run or claim stands when nothing is known: the only answer for an unknown value. */
export const LOWEST_STAGE = Object.freeze({
  Run: 'planned',
  Claim: 'proposed',
  Figure: 'proposed',
  Plan: 'proposed',
  Analysis: 'proposed'
})

/** What a basis item of an evidence answer can be. */
export const EVIDENCE_BASIS_KINDS = Object.freeze([
  'run_exit',
  'metrics_file',
  'claim_audit',
  'human'
])

/**
 * Long form for prose and tooltips, where a sentence has room and a bare stage reads clipped.
 * The Run ones say who saw what: "reported" is Aster's own record of an exit, not an agent's word.
 */
export const STAGE_PROSE = Object.freeze({
  Run: Object.freeze({
    planned: 'planned; nothing has run yet',
    launched: 'launched; no live process or recorded exit was observed',
    running: 'running now; Aster observed its process',
    reported: 'ended; Aster recorded its exit itself; no metrics were checked',
    measured: 'ended and its metrics file has data; no claim audited it',
    verified: 'a claim that cites it passed the audit',
    failed: 'failed',
    blocked: 'blocked; something is in the way',
    cancelled: 'cancelled before it finished',
    stale: 'was verified, but its record or metrics changed since'
  }),
  Claim: Object.freeze({
    proposed: 'proposed; no Run backs it yet',
    linked: 'linked to a Run; its number is not backed by that Run yet',
    supported: "its number matches the cited Run's metrics; the paper is not checked",
    audited: 'audit passed: metrics, record and manuscript agree'
  })
})

function trimmed(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** The phase noun when it is one of ours, else null (an unrecognized phase is never rendered). */
export function evidencePhase(value) {
  const phase = trimmed(value)
  return EVIDENCE_PHASES.includes(phase) ? phase : null
}

/** Stage values of a phase; an unknown phase has none. */
export function stagesOf(phase) {
  const known = evidencePhase(phase)
  return known ? STAGES_BY_PHASE[known] : []
}

/**
 * The stage a value names, else the lowest stage of the phase. Exact match after trimming: a
 * different case or a compound like `reported_and_verified` is not a stage and fails closed.
 */
export function normalizeStage(phase, value) {
  const known = evidencePhase(phase) ?? 'Run'
  const stage = trimmed(value)
  return STAGES_BY_PHASE[known].includes(stage) ? stage : LOWEST_STAGE[known]
}

export const normalizeRunStage = (value) => normalizeStage('Run', value)
export const normalizeClaimStage = (value) => normalizeStage('Claim', value)

/**
 * `Run · reported`. An unrecognized phase is left out, never guessed, and the stage is then read
 * on the Run ladder: the label is the lowest stage, not a claim.
 */
export function evidenceLabel(phase, value) {
  const known = evidencePhase(phase)
  const stage = normalizeStage(known ?? 'Run', value)
  return known ? `${known}${EVIDENCE_SEPARATOR}${stage}` : stage
}

/** The sentence form: `run: ended; Aster recorded its exit itself; no metrics were checked`. */
export function evidenceProse(phase, value) {
  const known = evidencePhase(phase)
  const prose = STAGE_PROSE[known === 'Run' ? 'Run' : 'Claim']
  const stage = normalizeStage(known ?? 'Run', value)
  const long = prose[stage]
  return known ? `${known.toLowerCase()}: ${long}` : long
}

/** Position on the ladder; side states and unknown values are -1 (they are not climbing). */
export function stageRank(phase, value) {
  const stage = trimmed(value)
  const known = evidencePhase(phase) ?? 'Run'
  const ladder = known === 'Run' ? RUN_STAGE_LADDER : CLAIM_STAGES
  return ladder.indexOf(stage)
}

/**
 * Whether the stage reached `minimum` on the ladder. A side state (failed, blocked, cancelled,
 * stale) never has: O4's verify node needs a Run that measured, not one that was once measured.
 */
export function stageAtLeast(phase, value, minimum) {
  const have = stageRank(phase, value)
  const need = stageRank(phase, minimum)
  return have >= 0 && need >= 0 && have >= need
}

/** True for everything below the top of the ladder, and for any side state or unknown value. */
export function isBelowVerified(phase, value) {
  const top = evidencePhase(phase) === 'Run' ? 'verified' : 'audited'
  return !stageAtLeast(phase, value, top)
}

const SUCCESS_WORDS = Object.freeze([
  'done',
  'complete',
  'completed',
  'ready',
  'passed',
  'success',
  'ok',
  'finished'
])
export const STAGE_WORDS_THAT_READ_AS_SUCCESS = SUCCESS_WORDS

/**
 * Where the exit was learned. Only these sources capture an exit themselves: `run exec` (the
 * harness waits on the child and writes the code it got) and the remote-run sync (which copies
 * the remote harness's own record). `run finish` (an agent's report) and a scheduler's state
 * are `reported` / `scheduler` and never count (Hermes verification_stop.py).
 */
export const EXIT_CAPTURE_SOURCES = Object.freeze(['aster-harness', 'aster-remote'])
export const EXIT_CAPTURE_EVIDENCE = 'process-exit'

/** Whether `run exec` (or the remote-run sync) itself recorded how the process ended. */
export function exitIsCaptured(execution) {
  return (
    execution?.evidence === EXIT_CAPTURE_EVIDENCE &&
    EXIT_CAPTURE_SOURCES.includes(execution?.source)
  )
}

/**
 * Facts for runStageFromFacts from a parsed run.json. What a manifest cannot say is passed in:
 * whether a live process was observed (`alive`) and whether the metrics file has data.
 */
export function runFactsFromManifest(manifest, { alive = false, metricsPresent = false } = {}) {
  const execution = manifest?.execution
  return {
    state: execution?.state ?? 'unknown',
    exitCaptured: exitIsCaptured(execution),
    exitCode: execution?.exitCode ?? null,
    launched: Boolean(manifest?.launch?.startedAt),
    alive,
    jobState: manifest?.job?.state ?? null,
    jobReason: manifest?.job?.reason ?? null,
    metricsPresent
  }
}

const HELD_REASON =
  /held|dependency|assocgrp|qos|reservation|reqnodenotavail|partitiondown|licenses/iu

/**
 * Stage of a Run from facts read off its records; the climb stops at the first thing the records
 * do not prove. Facts:
 *   state         execution.state of run.json: running | succeeded | failed | cancelled | unknown
 *   exitCaptured  execution.evidence is `process-exit` and its source is a capturing one
 *   exitCode      the recorded exit code
 *   launched      the Run records a launch
 *   alive         a live process was observed (same-host PID, remote phase, scheduler job running)
 *   jobState / jobReason  the scheduler's view, for `blocked`
 *   metricsPresent  the metrics file holds data
 *   claims        what the claims that cite this Run say: { verified, stale } (booleans)
 * Returns { stage, reason } where reason is a short English note for the one thing that held it back.
 */
export function runStageFromFacts(facts = {}) {
  const { state = 'unknown', exitCaptured = false, exitCode = null } = facts
  if (state === 'cancelled') {
    return { stage: 'cancelled', reason: null }
  }
  if (state === 'failed') {
    return { stage: 'failed', reason: null }
  }
  const held = facts.jobState === 'pending' && HELD_REASON.test(facts.jobReason ?? '')
  if (state === 'running' || state === 'unknown') {
    if (held) {
      return { stage: 'blocked', reason: `the scheduler holds the job (${facts.jobReason})` }
    }
    if (state === 'running' && facts.alive) {
      return { stage: 'running', reason: null }
    }
    return {
      stage: facts.launched || state === 'running' ? 'launched' : 'planned',
      reason: state === 'running' ? 'no live process was observed' : null
    }
  }
  // state === 'succeeded': someone launched it, but only a captured exit moves it further.
  if (!exitCaptured || exitCode !== 0) {
    return { stage: 'launched', reason: 'the exit was reported, not captured by run exec' }
  }
  if (!facts.metricsPresent) {
    return { stage: 'reported', reason: 'the metrics file is empty' }
  }
  const claims = facts.claims ?? {}
  if (claims.verified) {
    return { stage: 'verified', reason: null }
  }
  if (claims.stale) {
    return { stage: 'stale', reason: 'a claim citing it was verified before its record changed' }
  }
  return { stage: 'measured', reason: claims.cited ? 'no citing claim passed the audit' : null }
}

/**
 * Stage of a claim from facts of its last audit:
 *   evidenceCount   evidence entries
 *   linkedCount     entries whose Run exists
 *   agreeing        every stated entry's number matches its Run's metrics, hash and record current
 *   runsMeasured    every stated Run is `measured` or better (its exit was captured)
 *   auditPassed     the audit status is `verified`
 */
export function claimStageFromFacts(facts = {}) {
  if (!facts.evidenceCount || !facts.linkedCount) {
    return {
      stage: 'proposed',
      reason: facts.evidenceCount ? 'its Run is not in the project' : null
    }
  }
  if (!facts.agreeing || !facts.runsMeasured) {
    return {
      stage: 'linked',
      reason: !facts.agreeing
        ? 'a number or record disagrees with its Run'
        : 'its Run did not end with a captured exit and metrics'
    }
  }
  return facts.auditPassed
    ? { stage: 'audited', reason: null }
    : { stage: 'supported', reason: 'the manuscript is not checked or does not state the number' }
}
