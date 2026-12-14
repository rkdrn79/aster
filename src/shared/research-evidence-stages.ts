// Evidence stages for the app: the vocabulary (`Run · reported`) and the stage logic. The one
// implementation is `src/research-harness/research-evidence-stages.mjs`, which the harness CLI
// ships without the rest of the app; this file gives it a home under shared/. Nothing here reads
// files: the stage of a Run or claim is computed from its records by `research-evidence.mjs`.

export {
  CLAIM_STAGES,
  EVIDENCE_BASIS_KINDS,
  EVIDENCE_PHASES,
  EVIDENCE_SEPARATOR,
  EVIDENCE_STAGES_SCHEMA,
  EXIT_CAPTURE_EVIDENCE,
  EXIT_CAPTURE_SOURCES,
  LOWEST_STAGE,
  RUN_SIDE_STATES,
  RUN_STAGES,
  RUN_STAGE_LADDER,
  STAGE_PROSE,
  STAGE_WORDS_THAT_READ_AS_SUCCESS,
  claimStageFromFacts,
  evidenceLabel,
  evidencePhase,
  evidenceProse,
  exitIsCaptured,
  isBelowVerified,
  normalizeClaimStage,
  normalizeRunStage,
  normalizeStage,
  runFactsFromManifest,
  runStageFromFacts,
  stageAtLeast,
  stageRank,
  stagesOf
} from '../research-harness/research-evidence-stages.mjs'
export type {
  ClaimStage,
  ClaimStageFacts,
  EvidenceBasis,
  EvidenceBasisKind,
  EvidencePhase,
  RunStage,
  RunStageFacts
} from '../research-harness/research-evidence-stages.mjs'
