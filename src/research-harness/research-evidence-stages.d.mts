export const EVIDENCE_STAGES_SCHEMA: 'aster_evidence_stages/v1'
export const EVIDENCE_SEPARATOR: ' · '

export const EVIDENCE_PHASES: readonly ['Run', 'Claim', 'Figure', 'Plan', 'Analysis']
export type EvidencePhase = (typeof EVIDENCE_PHASES)[number]

export const RUN_STAGE_LADDER: readonly [
  'planned',
  'launched',
  'running',
  'reported',
  'measured',
  'verified'
]
export const RUN_SIDE_STATES: readonly ['failed', 'blocked', 'cancelled', 'stale']
export const RUN_STAGES: readonly [
  'planned',
  'launched',
  'running',
  'reported',
  'measured',
  'verified',
  'failed',
  'blocked',
  'cancelled',
  'stale'
]
export type RunStage = (typeof RUN_STAGES)[number]

export const CLAIM_STAGES: readonly ['proposed', 'linked', 'supported', 'audited']
export type ClaimStage = (typeof CLAIM_STAGES)[number]

export const LOWEST_STAGE: Readonly<Record<EvidencePhase, string>>

export const EVIDENCE_BASIS_KINDS: readonly ['run_exit', 'metrics_file', 'claim_audit', 'human']
export type EvidenceBasisKind = (typeof EVIDENCE_BASIS_KINDS)[number]

/** One record an evidence stage rests on. `hash` is a sha256 of that record's content. */
export type EvidenceBasis = {
  kind: EvidenceBasisKind
  ref: string
  hash: string | null
  at: string | null
}

export const STAGE_PROSE: Readonly<{
  Run: Readonly<Record<RunStage, string>>
  Claim: Readonly<Record<ClaimStage, string>>
}>
export const STAGE_WORDS_THAT_READ_AS_SUCCESS: readonly string[]
export const EXIT_CAPTURE_SOURCES: readonly ['aster-harness', 'aster-remote']
export const EXIT_CAPTURE_EVIDENCE: 'process-exit'

export function evidencePhase(value: unknown): EvidencePhase | null
export function stagesOf(phase: unknown): readonly string[]
export function normalizeStage(phase: unknown, value: unknown): string
export function normalizeRunStage(value: unknown): RunStage
export function normalizeClaimStage(value: unknown): ClaimStage
/** `Run · reported`; an unrecognized phase is left out. */
export function evidenceLabel(phase: unknown, value: unknown): string
export function evidenceProse(phase: unknown, value: unknown): string
export function stageRank(phase: unknown, value: unknown): number
export function stageAtLeast(phase: unknown, value: unknown, minimum: string): boolean
export function isBelowVerified(phase: unknown, value: unknown): boolean

export type RunStageFacts = {
  state?: string
  exitCaptured?: boolean
  exitCode?: number | null
  launched?: boolean
  alive?: boolean
  jobState?: string | null
  jobReason?: string | null
  metricsPresent?: boolean
  claims?: { verified?: boolean; stale?: boolean; cited?: boolean }
}
export function runStageFromFacts(facts?: RunStageFacts): { stage: RunStage; reason: string | null }

export type ClaimStageFacts = {
  evidenceCount?: number
  linkedCount?: number
  agreeing?: boolean
  runsMeasured?: boolean
  auditPassed?: boolean
}
export function claimStageFromFacts(facts?: ClaimStageFacts): {
  stage: ClaimStage
  reason: string | null
}

export function exitIsCaptured(execution: unknown): boolean
export function runFactsFromManifest(
  manifest: unknown,
  extra?: { alive?: boolean; metricsPresent?: boolean }
): RunStageFacts
