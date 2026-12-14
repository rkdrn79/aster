import type { EvidenceBasis, EvidencePhase } from './research-evidence-stages.mjs'

export type EvidenceAnswer = {
  /** `<experiment>/<run>` for a Run, `claim:<id>` for a claim. */
  ref: string
  phase: EvidencePhase
  /** A Run stage or a claim stage; see research-evidence-stages. */
  stage: string
  /** `Run · reported`. */
  label: string
  /** The records the stage rests on; never agent text. */
  basis: EvidenceBasis[]
  /** The one thing that held the stage back, in English, or null. */
  reason: string | null
}

/** The evidence stage of a Run (`<experiment>/<run>`) or a claim (`claim:<id>`), from records only. */
export function evidenceFor(projectPath: string, ref: string): Promise<EvidenceAnswer>

/** Stages of many Runs at once; `manifest` is the Run's parsed run.json, when the caller has it. */
export function runStages(
  projectPath: string,
  entries: { ref: string; paths: Record<string, string>; manifest?: unknown }[]
): Promise<Map<string, string>>

/** `claim audit` with each claim's `stage` beside its `status`. */
export function auditClaimsWithStages(
  projectPath: string,
  options?: { id?: string | null }
): Promise<unknown>
