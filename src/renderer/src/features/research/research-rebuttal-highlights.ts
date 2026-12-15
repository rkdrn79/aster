import type { RebuttalPoint } from '../../../../research-harness/research-rebuttal-model.mjs'
import { translate } from '@/i18n/i18n'

export type ReviewSegment = {
  start: number
  end: number
  text: string
  /** Points whose quote covers this stretch; empty for plain text. */
  points: RebuttalPoint[]
  /** Points whose quote begins here, so their label is drawn before the text. */
  starting: RebuttalPoint[]
}

/** Splits a review at every quote boundary, so overlapping quotes still highlight correctly. */
export function reviewSegments(text: string, points: readonly RebuttalPoint[]): ReviewSegment[] {
  const inside = points.filter((point) => point.start < point.end && point.end <= text.length)
  const cuts = new Set([0, text.length])
  for (const point of inside) {
    cuts.add(point.start)
    cuts.add(point.end)
  }
  const sorted = [...cuts].sort((left, right) => left - right)
  const segments: ReviewSegment[] = []
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const start = sorted[index]
    const end = sorted[index + 1]
    if (start === end) {
      continue
    }
    segments.push({
      start,
      end,
      text: text.slice(start, end),
      points: inside.filter((point) => point.start <= start && point.end >= end),
      starting: inside.filter((point) => point.start === start)
    })
  }
  return segments
}

export function pointKindLabel(kind: RebuttalPoint['kind']): string {
  switch (kind) {
    case 'weakness':
      return translate('research.rebuttal.pointKind.weakness', 'Weakness')
    case 'question':
      return translate('research.rebuttal.pointKind.question', 'Question')
    case 'minor':
      return translate('research.rebuttal.pointKind.minor', 'Minor')
  }
}

export function pointTypeLabel(type: RebuttalPoint['type']): string {
  switch (type) {
    case 'experiment-request':
      return translate('research.rebuttal.pointType.experimentRequest', 'Experiment request')
    case 'clarity':
      return translate('research.rebuttal.pointType.clarity', 'Clarity')
    case 'related-work':
      return translate('research.rebuttal.pointType.relatedWork', 'Related work')
    case 'novelty':
      return translate('research.rebuttal.pointType.novelty', 'Novelty')
    case 'soundness':
      return translate('research.rebuttal.pointType.soundness', 'Soundness')
    case 'reproducibility':
      return translate('research.rebuttal.pointType.reproducibility', 'Reproducibility')
    case 'presentation':
      return translate('research.rebuttal.pointType.presentation', 'Presentation')
    case 'typo':
      return translate('research.rebuttal.pointType.typo', 'Typo')
    case 'other':
      return translate('research.rebuttal.pointType.other', 'Other')
  }
}
