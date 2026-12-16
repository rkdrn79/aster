import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assembleGeneralResponse,
  assembleReviewerReplies,
  rebuttalReadiness
} from './research-rebuttal-assemble.mjs'
import { newRebuttalMeta, parseRebuttalMeta } from './research-rebuttal-model.mjs'
import { parseClusters, parsePoints } from './research-rebuttal-points.mjs'
import {
  limitsWithVenuePreset,
  REBUTTAL_VENUE_PRESETS,
  rebuttalCharLimits,
  rebuttalLimitSentence,
  rebuttalVenuePreset
} from './research-rebuttal-venues.mjs'

const NOW = '2026-12-16T00:00:00.000Z'

function metaWith(limits) {
  const base = newRebuttalMeta({ name: 'Round 1', now: NOW, replyChars: 3000 })
  return parseRebuttalMeta({ ...base, limits: { ...base.limits, ...limits } })
}

/** One reviewer with one answered concern of `chars` characters. */
function bundleOf(limits, chars) {
  const meta = parseRebuttalMeta({ ...metaWith(limits), reviewers: [{ id: 'R1', label: '' }] })
  const quote = 'No comparison with DiffusionDet on COCO.'
  const points = parsePoints([{ id: 'R1-W1', kind: 'weakness', type: 'clarity', quote }], {
    reviewers: meta.reviewers,
    reviews: { R1: quote }
  })
  const clusters = parseClusters(
    [
      {
        id: 'C1',
        title: 'Baseline',
        points: ['R1-W1'],
        action: 'text',
        general: true,
        response: 'x'.repeat(chars)
      }
    ],
    { pointIds: ['R1-W1'] }
  )
  return { meta, points, clusters, promises: [] }
}

test('each venue preset resolves to its limit, or to no character limit', () => {
  const resolved = Object.fromEntries(
    REBUTTAL_VENUE_PRESETS.map((preset) => [
      preset.id,
      rebuttalCharLimits(metaWith({ preset: preset.id })).reply
    ])
  )
  assert.deepEqual(resolved, {
    neurips: { limit: 10_000, perComment: false },
    iclr: { limit: 5_000, perComment: true },
    icml: { limit: 5_000, perComment: false },
    cvf: { limit: null, perComment: false },
    'acl-arr': { limit: 5_000, perComment: false },
    aaai: { limit: 2_500, perComment: false }
  })
  assert.deepEqual(
    REBUTTAL_VENUE_PRESETS.map((preset) => preset.label),
    ['NeurIPS', 'ICLR', 'ICML', 'CVPR/ICCV/ECCV', 'ACL ARR', 'AAAI']
  )
})

test('a rebuttal with only numbers reads as Custom with those numbers, and keeps a preset through a save', () => {
  const old = metaWith({ replyChars: 4200, generalChars: 6000 })
  assert.equal(rebuttalVenuePreset(old), null)
  assert.deepEqual(rebuttalCharLimits(old), {
    reply: { limit: 4200, perComment: false },
    general: { limit: 6000, perComment: false }
  })
  assert.equal(rebuttalVenuePreset(metaWith({ preset: 'a-venue-from-a-newer-app' })), null)
  assert.equal(parseRebuttalMeta(metaWith({ preset: 'iclr' })).limits.preset, 'iclr')
})

test('picking a preset stores its numbers for older apps; Custom and a PDF venue keep the typed ones', () => {
  const typed = metaWith({ replyChars: 4200, generalChars: 6000, pdfPages: 2 }).limits
  assert.deepEqual(limitsWithVenuePreset(typed, 'neurips'), {
    ...typed,
    preset: 'neurips',
    replyChars: 10_000,
    generalChars: 10_000
  })
  assert.deepEqual(limitsWithVenuePreset(typed, 'cvf'), { ...typed, preset: 'cvf', pdfPages: 1 })
  assert.deepEqual(limitsWithVenuePreset(typed, 'custom'), { ...typed, preset: 'custom' })
})

test('replies follow the preset: a hard cap is over, a per-comment cap and a PDF venue never are', () => {
  const at = (preset, chars) => {
    const bundle = bundleOf({ preset }, chars)
    return { reply: assembleReviewerReplies(bundle)[0], general: assembleGeneralResponse(bundle) }
  }
  const neurips = at('neurips', 10_500)
  assert.equal(neurips.reply.limit, 10_000)
  assert.equal(neurips.reply.over, true)
  assert.equal(neurips.general.over, true)
  assert.equal(at('neurips', 9_000).reply.over, false)
  const iclr = at('iclr', 12_000)
  assert.deepEqual([iclr.reply.limit, iclr.reply.perComment, iclr.reply.over], [5_000, true, false])
  const cvf = at('cvf', 20_000)
  assert.deepEqual([cvf.reply.limit, cvf.reply.over, cvf.general.limit], [null, false, null])
  assert.deepEqual(rebuttalReadiness(bundleOf({ preset: 'cvf' }, 20_000)).overLimit, [])
  assert.deepEqual(rebuttalReadiness(bundleOf({ preset: 'aaai' }, 2_600)).overLimit, [
    'R1',
    'general'
  ])
})

test('agents read the same rule in one sentence', () => {
  assert.match(rebuttalLimitSentence(metaWith({})), /3000 characters per reviewer reply/u)
  assert.match(rebuttalLimitSentence(metaWith({ preset: 'iclr' })), /per OpenReview comment/u)
  assert.match(rebuttalLimitSentence(metaWith({ preset: 'cvf' })), /^No character limit/u)
  assert.match(rebuttalLimitSentence(metaWith({ preset: 'neurips' })), /this year's call/u)
})
