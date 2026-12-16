// Venue presets for a rebuttal's character limits. Why no node imports: the app reads them too.
// Read from each venue's public pages on 2026-12-16. Every venue changes its rule from year to
// year, so the app says "Check this year's call" beside each preset.
//
// | Preset         | Rule                                                       | Year | Source |
// | NeurIPS        | 10,000 characters per review, no global response           | 2026 | https://neurips.cc/Conferences/2026/MainTrackHandbook |
// | ICLR           | 5,000 per OpenReview comment, any number of comments       | 2026 | https://iclr.cc/Conferences/2026/AuthorGuide (a cap per comment, no number); OpenReview's comment box: https://docs.openreview.net/reference/default-forms/default-comment-form |
// | ICML           | 5,000 per round (rebuttal, follow-up) to each review        | 2027 | https://icml.cc/Conferences/2027/ReviewerInstructions |
// | CVPR/ICCV/ECCV | a one-page PDF, no character limit                          | 2027 | https://cvpr.thecvf.com/Conferences/2027/AuthorGuidelines, https://iccv.thecvf.com/Conferences/2025/AuthorGuidelines |
// | ACL ARR        | 5,000 per review response, plus one general response       | 2026 | https://aclrollingreview.org/authors |
// | AAAI           | one 2,500-character response to all reviews                | 2026 | https://aaai.org/conference/aaai/aaai-26/aaai-26-faq-for-authors-rebuttal/ (AAAI-27 states none yet) |

/**
 * `reviewer`: a cap on each reviewer's reply. `comment`: a cap on each OpenReview comment, and a
 * longer reply is posted as several. `paper`: one response for all reviews. `pdf`: a one-page PDF.
 */
export const REBUTTAL_VENUE_RULES = ['reviewer', 'comment', 'paper', 'pdf']

export const REBUTTAL_VENUE_PRESETS = [
  { id: 'neurips', label: 'NeurIPS', year: 2026, rule: 'reviewer', chars: 10_000 },
  { id: 'iclr', label: 'ICLR', year: 2026, rule: 'comment', chars: 5_000 },
  { id: 'icml', label: 'ICML', year: 2027, rule: 'reviewer', chars: 5_000 },
  { id: 'cvf', label: 'CVPR/ICCV/ECCV', year: 2027, rule: 'pdf', chars: null },
  { id: 'acl-arr', label: 'ACL ARR', year: 2026, rule: 'reviewer', chars: 5_000 },
  { id: 'aaai', label: 'AAAI', year: 2026, rule: 'paper', chars: 2_500 }
]

/** The number the person types: today's behaviour, and how a rebuttal without a preset reads. */
export const CUSTOM_REBUTTAL_PRESET = 'custom'

/** The preset `meta.limits.preset` names, or null for Custom (absent, `custom`, or unknown). */
export function rebuttalVenuePreset(meta) {
  const id = meta?.limits?.preset
  return REBUTTAL_VENUE_PRESETS.find((preset) => preset.id === id) ?? null
}

/**
 * The limits replies are measured against. A preset's own number wins over the stored one; a
 * one-page-PDF venue has none (`limit: null`); a per-comment cap never makes a reply "over".
 */
export function rebuttalCharLimits(meta) {
  const preset = rebuttalVenuePreset(meta)
  if (!preset) {
    return {
      reply: { limit: meta.limits.replyChars, perComment: false },
      general: { limit: meta.limits.generalChars, perComment: false }
    }
  }
  const rule = { limit: preset.chars, perComment: preset.rule === 'comment' }
  return { reply: rule, general: rule }
}

/** How many characters `chars` is over a cap that cannot be split; 0 when within it or no cap. */
export function charsOverLimit(chars, { limit, perComment }) {
  return limit === null || perComment ? 0 : Math.max(0, chars - limit)
}

/**
 * The limits to store when the person picks `id`. A preset with a number also writes it into
 * `replyChars` and `generalChars`, so an older app that knows only the numbers reads the same;
 * the PDF preset sets one page.
 */
export function limitsWithVenuePreset(limits, id) {
  const preset = REBUTTAL_VENUE_PRESETS.find((entry) => entry.id === id)
  if (!preset) {
    return { ...limits, preset: CUSTOM_REBUTTAL_PRESET }
  }
  return preset.chars === null
    ? { ...limits, preset: preset.id, pdfPages: 1 }
    : { ...limits, preset: preset.id, replyChars: preset.chars, generalChars: preset.chars }
}

/** One English sentence of the limits, for agent prompts and the CLI. */
export function rebuttalLimitSentence(meta) {
  const preset = rebuttalVenuePreset(meta)
  const pdf = `${meta.limits.pdfPages} page(s) for the PDF`
  if (!preset) {
    return `Reply limit: ${meta.limits.replyChars} characters per reviewer reply, ${meta.limits.generalChars} for the general response, ${pdf}.`
  }
  const source = `${preset.label} ${preset.year}; the person should check this year's call`
  switch (preset.rule) {
    case 'reviewer':
      return `Reply limit (${source}): ${preset.chars} characters per reviewer reply and for the general response, ${pdf}.`
    case 'comment':
      return `Reply limit (${source}): ${preset.chars} characters per OpenReview comment; a longer reply is posted as several comments. ${pdf}.`
    case 'paper':
      return `Reply limit (${source}): one response of ${preset.chars} characters to all reviews, best written as the general response. ${pdf}.`
    case 'pdf':
      return `No character limit (${source}): the rebuttal is a one-page PDF.`
  }
  return ''
}
