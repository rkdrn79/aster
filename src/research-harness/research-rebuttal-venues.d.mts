import type { RebuttalMeta } from './research-rebuttal-model.mjs'

export type RebuttalVenueRule = 'reviewer' | 'comment' | 'paper' | 'pdf'
export type RebuttalVenuePreset = {
  id: string
  label: string
  year: number
  rule: RebuttalVenueRule
  /** Null for a one-page-PDF venue: no character limit. */
  chars: number | null
}
/** What a reply is measured against: no limit (null), a cap, or a cap on each comment. */
export type RebuttalCharLimit = { limit: number | null; perComment: boolean }

export const REBUTTAL_VENUE_RULES: readonly RebuttalVenueRule[]
export const REBUTTAL_VENUE_PRESETS: readonly RebuttalVenuePreset[]
export const CUSTOM_REBUTTAL_PRESET: 'custom'
export function rebuttalVenuePreset(meta: Pick<RebuttalMeta, 'limits'>): RebuttalVenuePreset | null
export function rebuttalCharLimits(meta: Pick<RebuttalMeta, 'limits'>): {
  reply: RebuttalCharLimit
  general: RebuttalCharLimit
}
export function charsOverLimit(chars: number, rule: RebuttalCharLimit): number
export function limitsWithVenuePreset(
  limits: RebuttalMeta['limits'],
  id: string
): RebuttalMeta['limits']
export function rebuttalLimitSentence(meta: Pick<RebuttalMeta, 'limits'>): string
