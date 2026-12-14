// Vectors adapted from oh-my-hermes tests/test_evidence_labels_policy.py (MIT, (c) 2026
// oh-my-hermes contributors): the labels gated against the ways they could lie.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CLAIM_STAGES,
  EVIDENCE_PHASES,
  EVIDENCE_SEPARATOR,
  LOWEST_STAGE,
  RUN_SIDE_STATES,
  RUN_STAGES,
  RUN_STAGE_LADDER,
  STAGE_PROSE,
  STAGE_WORDS_THAT_READ_AS_SUCCESS,
  claimStageFromFacts,
  evidenceLabel,
  evidenceProse,
  isBelowVerified,
  normalizeClaimStage,
  normalizeRunStage,
  normalizeStage,
  runFactsFromManifest,
  runStageFromFacts,
  stageAtLeast,
  stageRank,
  stagesOf
} from './research-evidence-stages.mjs'

test('the stage words ship verbatim', () => {
  assert.deepEqual(
    [...RUN_STAGE_LADDER],
    ['planned', 'launched', 'running', 'reported', 'measured', 'verified']
  )
  assert.deepEqual([...RUN_SIDE_STATES], ['failed', 'blocked', 'cancelled', 'stale'])
  assert.deepEqual([...CLAIM_STAGES], ['proposed', 'linked', 'supported', 'audited'])
  assert.deepEqual([...EVIDENCE_PHASES], ['Run', 'Claim', 'Figure', 'Plan', 'Analysis'])
  assert.equal(EVIDENCE_SEPARATOR, ' · ')
})

test('every stage has a label, a prose form, and the prose is one plain line', () => {
  for (const [phase, stages] of [
    ['Run', RUN_STAGES],
    ['Claim', CLAIM_STAGES]
  ]) {
    for (const stage of stages) {
      assert.ok(STAGE_PROSE[phase][stage], `${String(phase)} ${String(stage)} has prose`)
      const texts = [evidenceLabel(phase, stage), evidenceProse(phase, stage)]
      for (const text of texts) {
        assert.doesNotMatch(text, /\n/u)
        assert.ok(
          [...text].every((char) => char.charCodeAt(0) < 128 || char === '·'),
          text
        )
      }
    }
  }
})

test('phase words are nouns, never gerunds, and never collide with a stage word', () => {
  const stageWords = new Set([...RUN_STAGES, ...CLAIM_STAGES])
  for (const phase of EVIDENCE_PHASES) {
    assert.ok(!phase.toLowerCase().endsWith('ing'), phase)
    assert.ok(!stageWords.has(phase.toLowerCase()), phase)
  }
})

test('the lowest stage of each phase carries no success word', () => {
  for (const phase of EVIDENCE_PHASES) {
    const lowest = LOWEST_STAGE[phase]
    for (const word of STAGE_WORDS_THAT_READ_AS_SUCCESS) {
      assert.ok(!lowest.includes(word), `${lowest} contains ${word}`)
    }
  }
  for (const stage of ['planned', 'launched', 'blocked', 'stale']) {
    for (const word of STAGE_WORDS_THAT_READ_AS_SUCCESS) {
      assert.ok(!stage.includes(word), `${stage} contains ${word}`)
    }
  }
})

test('every label fits the narrow table budgets whole', () => {
  for (const phase of EVIDENCE_PHASES) {
    for (const stage of stagesOf(phase)) {
      for (const limit of [20, 32, 80]) {
        const label = evidenceLabel(phase, stage)
        assert.ok(label.length <= limit, `${label} (${label.length}) over ${limit}`)
      }
    }
  }
  // A hostile clip must not turn the lowest stage into a longer-sounding claim.
  assert.equal(evidenceLabel('Run', 'planned').slice(0, 14), 'Run · planned')
})

test('an unknown value fails closed to the lowest stage', () => {
  for (const value of [
    '',
    '   ',
    undefined,
    null,
    42,
    'some_future_stage',
    'reported_and_verified',
    'REPORTED',
    'Verified',
    'done',
    'success',
    'ready'
  ]) {
    assert.equal(normalizeRunStage(value), 'planned', String(value))
    assert.equal(normalizeClaimStage(value), 'proposed', String(value))
  }
  assert.equal(normalizeRunStage('  reported '), 'reported')
  // A claim stage is not a Run stage: wrong ladder fails closed too.
  assert.equal(normalizeRunStage('audited'), 'planned')
  assert.equal(normalizeClaimStage('measured'), 'proposed')
})

test('no label is ever the bare word unknown', () => {
  for (const value of ['', 'junk', 'unknown', 'pending']) {
    assert.notEqual(evidenceLabel('Run', value), 'unknown')
    assert.ok(!evidenceLabel('Run', value).includes('unknown'))
  }
})

test('the combined label reads phase then stage, with no dangling separator', () => {
  assert.equal(evidenceLabel('Run', 'reported'), `Run${EVIDENCE_SEPARATOR}reported`)
  assert.equal(evidenceLabel('Claim', 'audited'), `Claim${EVIDENCE_SEPARATOR}audited`)
  assert.equal(evidenceLabel('Run', 'junk'), 'Run · planned')
  // An unrecognized phase is left out rather than rendered or guessed.
  assert.equal(evidenceLabel('Deploying', 'reported'), 'reported')
  assert.equal(evidenceLabel('Running', 'reported'), 'reported')
  assert.ok(!evidenceLabel('Deploying', 'reported').includes(EVIDENCE_SEPARATOR))
  assert.equal(evidenceLabel('Figure', 'linked'), 'Figure · linked')
})

test('the prose form is a sentence a person can read aloud', () => {
  assert.equal(evidenceProse('Run', 'planned'), 'run: planned; nothing has run yet')
  assert.equal(evidenceProse('Claim', 'proposed'), 'claim: proposed; no Run backs it yet')
})

test('rank climbs the ladder; side states and unknown values never reach a minimum', () => {
  assert.deepEqual(
    RUN_STAGE_LADDER.map((stage) => stageRank('Run', stage)),
    [0, 1, 2, 3, 4, 5]
  )
  assert.ok(stageAtLeast('Run', 'verified', 'measured'))
  assert.ok(stageAtLeast('Run', 'measured', 'measured'))
  assert.ok(!stageAtLeast('Run', 'reported', 'measured'))
  for (const side of RUN_SIDE_STATES) {
    assert.ok(!stageAtLeast('Run', side, 'planned'), side)
  }
  assert.ok(!stageAtLeast('Run', 'bogus', 'planned'))
  assert.ok(stageAtLeast('Claim', 'audited', 'supported'))
})

test('only the top of a ladder is not below verified', () => {
  for (const stage of RUN_STAGES) {
    assert.equal(isBelowVerified('Run', stage), stage !== 'verified', stage)
  }
  for (const stage of CLAIM_STAGES) {
    assert.equal(isBelowVerified('Claim', stage), stage !== 'audited', stage)
  }
  assert.ok(isBelowVerified('Run', 'stale'))
  assert.ok(isBelowVerified('Run', 'junk'))
})

test('every execution state a run.json can hold lands on a known stage', () => {
  for (const state of ['unknown', 'running', 'succeeded', 'failed', 'cancelled']) {
    const { stage } = runStageFromFacts({ state, launched: true })
    assert.ok(RUN_STAGES.includes(stage), `${state} -> ${stage}`)
  }
  assert.equal(runStageFromFacts({}).stage, 'planned')
})

test('a self-reported finish never reads as a captured one', () => {
  // `completed` in OMH is the executor's own report: the label must not promote it.
  const reportedByAgent = runStageFromFacts({
    state: 'succeeded',
    exitCode: 0,
    exitCaptured: false,
    launched: true,
    metricsPresent: true,
    claims: { verified: true }
  })
  assert.equal(reportedByAgent.stage, 'launched')
  assert.match(reportedByAgent.reason, /not captured/u)
  // Captured, but a non-zero code under a "succeeded" state is not a success either.
  assert.equal(
    runStageFromFacts({ state: 'succeeded', exitCode: 1, exitCaptured: true, launched: true })
      .stage,
    'launched'
  )
  // Even with no launch record, someone says it ran: launched, never planned, never reported.
  assert.equal(runStageFromFacts({ state: 'succeeded', exitCode: 0 }).stage, 'launched')
})

test('the ladder climbs only as far as the records prove', () => {
  const captured = { state: 'succeeded', exitCode: 0, exitCaptured: true, launched: true }
  assert.equal(runStageFromFacts({ state: 'running', launched: true }).stage, 'launched')
  assert.equal(
    runStageFromFacts({ state: 'running', launched: true, alive: true }).stage,
    'running'
  )
  assert.equal(runStageFromFacts(captured).stage, 'reported')
  assert.equal(runStageFromFacts({ ...captured, metricsPresent: true }).stage, 'measured')
  assert.equal(
    runStageFromFacts({ ...captured, metricsPresent: true, claims: { verified: true } }).stage,
    'verified'
  )
  assert.equal(
    runStageFromFacts({ ...captured, metricsPresent: true, claims: { stale: true } }).stage,
    'stale'
  )
  // Verified needs the climb below it: a claim audit alone cannot lift a Run with no metrics.
  assert.equal(runStageFromFacts({ ...captured, claims: { verified: true } }).stage, 'reported')
})

test('failed, cancelled and blocked are side states that never claim success', () => {
  assert.equal(runStageFromFacts({ state: 'failed', metricsPresent: true }).stage, 'failed')
  assert.equal(runStageFromFacts({ state: 'cancelled', launched: true }).stage, 'cancelled')
  const held = runStageFromFacts({
    state: 'running',
    launched: true,
    jobState: 'pending',
    jobReason: 'JobHeldUser'
  })
  assert.equal(held.stage, 'blocked')
  assert.equal(
    runStageFromFacts({
      state: 'running',
      launched: true,
      jobState: 'pending',
      jobReason: 'Priority'
    }).stage,
    'launched'
  )
})

test('a claim climbs proposed to audited only on audit facts', () => {
  assert.equal(claimStageFromFacts({}).stage, 'proposed')
  assert.equal(claimStageFromFacts({ evidenceCount: 1, linkedCount: 0 }).stage, 'proposed')
  assert.equal(claimStageFromFacts({ evidenceCount: 1, linkedCount: 1 }).stage, 'linked')
  assert.equal(
    claimStageFromFacts({ evidenceCount: 1, linkedCount: 1, agreeing: true }).stage,
    'linked'
  )
  const supported = { evidenceCount: 1, linkedCount: 1, agreeing: true, runsMeasured: true }
  assert.equal(claimStageFromFacts(supported).stage, 'supported')
  assert.equal(claimStageFromFacts({ ...supported, auditPassed: true }).stage, 'audited')
  // An audit that passed on a Run whose exit was never captured is still only linked.
  assert.equal(
    claimStageFromFacts({ ...supported, runsMeasured: false, auditPassed: true }).stage,
    'linked'
  )
})

test('normalizeStage reads an unrecognized phase on the Run ladder', () => {
  assert.equal(normalizeStage('Deploying', 'reported'), 'reported')
  assert.equal(normalizeStage('Deploying', 'audited'), 'planned')
  assert.deepEqual(stagesOf('Deploying'), [])
})

test('only run exec and the remote-run sync capture an exit; a report, a scheduler or nothing does not', () => {
  const finished = (source, evidence) => ({
    execution: { state: 'succeeded', exitCode: 0, source, evidence },
    launch: { startedAt: '2026-12-14T00:00:00.000Z' }
  })
  const captured = (manifest) => runFactsFromManifest(manifest).exitCaptured
  assert.equal(captured(finished('aster-harness', 'process-exit')), true)
  assert.equal(captured(finished('aster-remote', 'process-exit')), true)
  // `run finish` is an agent's report, `aster-slurm` is the scheduler's view of the job.
  assert.equal(captured(finished('aster-harness', 'reported')), false)
  assert.equal(captured(finished('aster-slurm', 'scheduler')), false)
  assert.equal(captured(finished('aster-slurm', 'process-exit')), false)
  // A run.json written by hand has neither field.
  assert.equal(captured(finished(undefined, undefined)), false)
  assert.equal(captured({ execution: { state: 'succeeded', exitCode: 0 } }), false)
  assert.equal(captured(null), false)
  const facts = runFactsFromManifest(finished('aster-remote', 'process-exit'), {
    metricsPresent: true
  })
  assert.equal(runStageFromFacts(facts).stage, 'measured')
})
