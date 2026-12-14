import type { CriterionStatus, GraphCriterionRead } from './research-graph-schema.mjs'

export const RUN_STAGE_ORDER: readonly string[]
export const RUN_SIDE_STATES: readonly string[]
export type EvidenceFor = (
  project: string,
  ref: string
) => Promise<{
  stage: string
  basis: { kind: string; ref: string; hash: string | null; at: string | null }[]
}>

export type CriterionResult = {
  id: string
  status: CriterionStatus
  reasons: string[]
  text?: string
  runs?: { run: string; stage: string }[]
  manuscript?: string | null
  values?: { value: number; line: number | null }[]
}

export function reachesMeasured(stage: string): boolean
export function runEvidence(
  project: string,
  run: string,
  evidenceFor?: EvidenceFor
): Promise<EvidenceAnswer>
export function checkCriteria(
  project: string,
  criteria: readonly string[],
  options?: { evidenceFor?: EvidenceFor; audit?: (project: string) => Promise<unknown> }
): Promise<CriterionResult[]>
export function criterionLines(results: readonly CriterionResult[]): string[]
export function attemptToken(): string
export function parseCriterionLines(
  text: string,
  ids: readonly string[],
  token: string
): Record<string, { status: CriterionStatus; note: string }>
export function combineCriteria(
  results: readonly CriterionResult[],
  prose?: Record<string, { status: CriterionStatus; note: string }> | null
): Record<string, GraphCriterionRead>
export function proseReviewPrompt(
  results: readonly CriterionResult[],
  options: { token: string; handoff: string }
): string
