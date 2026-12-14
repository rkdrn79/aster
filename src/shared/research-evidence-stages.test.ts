import { describe, expect, it } from 'vitest'
import {
  CLAIM_STAGES,
  EVIDENCE_PHASES,
  RUN_STAGES,
  claimStageFromFacts,
  evidenceLabel,
  isBelowVerified,
  normalizeClaimStage,
  normalizeRunStage,
  runStageFromFacts,
  stageAtLeast,
  type ClaimStage,
  type RunStage
} from './research-evidence-stages'

describe('evidence stages for the app', () => {
  it('re-exports the harness vocabulary, typed', () => {
    const run: RunStage = normalizeRunStage('reported')
    const claim: ClaimStage = normalizeClaimStage('audited')
    expect(evidenceLabel('Run', run)).toBe('Run · reported')
    expect(evidenceLabel('Claim', claim)).toBe('Claim · audited')
    expect(RUN_STAGES).toContain('stale')
    expect(CLAIM_STAGES).toHaveLength(4)
    expect(EVIDENCE_PHASES).toEqual(['Run', 'Claim', 'Figure', 'Plan', 'Analysis'])
  })

  it('fails closed on anything it does not know', () => {
    expect(normalizeRunStage('VERIFIED')).toBe('planned')
    expect(normalizeRunStage(undefined)).toBe('planned')
    expect(normalizeClaimStage('verified')).toBe('proposed')
    expect(isBelowVerified('Run', 'verified')).toBe(false)
    expect(isBelowVerified('Run', 'whatever')).toBe(true)
  })

  it('answers the question the research graph asks: did this Run measure?', () => {
    expect(stageAtLeast('Run', 'measured', 'measured')).toBe(true)
    expect(stageAtLeast('Run', 'verified', 'measured')).toBe(true)
    expect(stageAtLeast('Run', 'stale', 'measured')).toBe(false)
    expect(stageAtLeast('Run', 'reported', 'measured')).toBe(false)
  })

  it('computes stages from record facts', () => {
    expect(
      runStageFromFacts({
        state: 'succeeded',
        exitCode: 0,
        exitCaptured: true,
        metricsPresent: true
      }).stage
    ).toBe('measured')
    expect(
      claimStageFromFacts({
        evidenceCount: 1,
        linkedCount: 1,
        agreeing: true,
        runsMeasured: true,
        auditPassed: true
      }).stage
    ).toBe('audited')
  })
})
