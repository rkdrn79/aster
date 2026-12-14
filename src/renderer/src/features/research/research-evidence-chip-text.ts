import { translate } from '@/i18n/i18n'
import {
  EVIDENCE_SEPARATOR,
  evidencePhase,
  normalizeStage,
  stageRank,
  type EvidencePhase
} from '../../../../shared/research-evidence-stages'

// Visible words of the evidence stages (plan 4.6-1). The English words are the vocabulary of
// src/research-harness/research-evidence-stages.mjs; each has a Korean catalog entry. The stage
// is never invented here: an unknown value reads as the lowest stage.

/** One call per key so the localization scanner can see every key and fallback. */
function stageWord(phase: EvidencePhase, stage: string): string {
  switch (stage) {
    case 'planned':
      return translate('research.evidence.stage.planned', 'planned')
    case 'launched':
      return translate('research.evidence.stage.launched', 'launched')
    case 'running':
      return translate('research.evidence.stage.running', 'running')
    case 'reported':
      return translate('research.evidence.stage.reported', 'reported')
    case 'measured':
      return translate('research.evidence.stage.measured', 'measured')
    case 'verified':
      return translate('research.evidence.stage.verified', 'verified')
    case 'failed':
      return translate('research.evidence.stage.failed', 'failed')
    case 'blocked':
      return translate('research.evidence.stage.blocked', 'blocked')
    case 'cancelled':
      return translate('research.evidence.stage.cancelled', 'cancelled')
    case 'stale':
      return translate('research.evidence.stage.stale', 'stale')
    case 'proposed':
      return translate('research.evidence.stage.proposed', 'proposed')
    case 'linked':
      return translate('research.evidence.stage.linked', 'linked')
    case 'supported':
      return translate('research.evidence.stage.supported', 'supported')
    case 'audited':
      return translate('research.evidence.stage.audited', 'audited')
    default:
      return phase
  }
}

function phaseWord(phase: EvidencePhase): string {
  switch (phase) {
    case 'Run':
      return translate('research.evidence.phase.run', 'Run')
    case 'Claim':
      return translate('research.evidence.phase.claim', 'Claim')
    case 'Figure':
      return translate('research.evidence.phase.figure', 'Figure')
    case 'Plan':
      return translate('research.evidence.phase.plan', 'Plan')
    case 'Analysis':
      return translate('research.evidence.phase.analysis', 'Analysis')
  }
}

/** The sentence behind the chip, for hover and screen readers. */
function stageSentence(phase: EvidencePhase, stage: string): string {
  switch (stage) {
    case 'planned':
      return translate('research.evidence.prose.planned', 'planned; nothing has run yet')
    case 'launched':
      return translate(
        'research.evidence.prose.launched',
        'launched; no live process or recorded exit was observed'
      )
    case 'running':
      return translate('research.evidence.prose.running', 'running now; Aster observed its process')
    case 'reported':
      return translate(
        'research.evidence.prose.reported',
        'ended; Aster recorded its exit itself; no metrics were checked'
      )
    case 'measured':
      return translate(
        'research.evidence.prose.measured',
        'ended and its metrics file has data; no claim audited it'
      )
    case 'verified':
      return translate('research.evidence.prose.verified', 'a claim that cites it passed the audit')
    case 'failed':
      return translate('research.evidence.prose.failed', 'failed')
    case 'blocked':
      return translate('research.evidence.prose.blocked', 'blocked; something is in the way')
    case 'cancelled':
      return translate('research.evidence.prose.cancelled', 'cancelled before it finished')
    case 'stale':
      return translate(
        'research.evidence.prose.stale',
        'was verified, but its record or metrics changed since'
      )
    case 'proposed':
      return translate('research.evidence.prose.proposed', 'proposed; no Run backs it yet')
    case 'linked':
      return translate(
        'research.evidence.prose.linked',
        'linked to a Run; its number is not backed by that Run yet'
      )
    case 'supported':
      return translate(
        'research.evidence.prose.supported',
        "its number matches the cited Run's metrics; the paper is not checked"
      )
    case 'audited':
      return translate(
        'research.evidence.prose.audited',
        'audit passed: metrics, record and manuscript agree'
      )
    default:
      return phase
  }
}

export type EvidenceDot = 'hollow' | 'partial' | 'top' | 'bad' | 'warn'

/** The state dot: hollow at the lowest stage, filled once records back it, green at the top. */
export function evidenceDot(phase: EvidencePhase, stage: string): EvidenceDot {
  if (stage === 'failed') {
    return 'bad'
  }
  if (stage === 'blocked' || stage === 'stale') {
    return 'warn'
  }
  if (stage === 'verified' || stage === 'audited') {
    return 'top'
  }
  return stageRank(phase, stage) <= 0 ? 'hollow' : 'partial'
}

export type EvidenceChipFacts = {
  phase: EvidencePhase
  stage: string
  /** `Run · reported`, in the UI language. */
  text: string
  /** The stage alone, for tight rows. */
  stageText: string
  /** The sentence for hover and screen readers. */
  title: string
  dot: EvidenceDot
}

/**
 * Everything a chip shows. A stage this build does not know reads as the phase's lowest stage, and
 * an unrecognized phase is not rendered (the stage is then read on the Run ladder).
 */
export function evidenceChipFacts(phase: string, stage: unknown): EvidenceChipFacts | null {
  const known = evidencePhase(phase)
  if (!known) {
    return null
  }
  const normalized = normalizeStage(known, stage)
  const stageText = stageWord(known, normalized)
  const text = `${phaseWord(known)}${EVIDENCE_SEPARATOR}${stageText}`
  return {
    phase: known,
    stage: normalized,
    text,
    stageText,
    title: `${text}: ${stageSentence(known, normalized)}`,
    dot: evidenceDot(known, normalized)
  }
}
