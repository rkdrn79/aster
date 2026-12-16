import { describe, expect, it } from 'vitest'
import {
  newRebuttalMeta,
  parseRebuttalMeta,
  type RebuttalBundle
} from '../../../../research-harness/research-rebuttal-model.mjs'
import {
  parseClusters,
  parsePoints
} from '../../../../research-harness/research-rebuttal-points.mjs'
import {
  buildRebuttalExport,
  rebuttalExportFileName,
  rebuttalExportIssueLines
} from './research-rebuttal-export'

const REVIEWS = {
  R1: 'The steps ablation only covers 10 and 50 steps.',
  R2: 'Token merging baselines are missing.'
}

function bundle(
  clusters: {
    id: string
    points: string[]
    response: string
    status: 'todo' | 'drafting' | 'done'
  }[],
  limit = 5000,
  preset?: string
): RebuttalBundle {
  const meta = parseRebuttalMeta({
    ...newRebuttalMeta({
      name: 'ICLR 2027 rebuttal',
      slug: 'iclr-2027',
      venue: 'ICLR 2027',
      now: ''
    }),
    limits: { replyChars: limit, generalChars: limit, ...(preset ? { preset } : {}) },
    reviewers: [
      { id: 'R1', label: 'Reviewer Xy12' },
      { id: 'R2', label: '' }
    ]
  })
  const points = parsePoints(
    [
      {
        id: 'R1-W1',
        kind: 'weakness',
        type: 'experiment-request',
        summary: 'Steps',
        quote: REVIEWS.R1
      },
      {
        id: 'R2-W1',
        kind: 'weakness',
        type: 'experiment-request',
        summary: 'Baselines',
        quote: REVIEWS.R2
      }
    ],
    { reviewers: meta.reviewers, reviews: REVIEWS }
  )
  const parsed = parseClusters(
    clusters.map((cluster) => ({
      ...cluster,
      title: `Concern ${cluster.id}`,
      action: 'clarify'
    })),
    { pointIds: points.map((point: { id: string }) => point.id) }
  )
  return { meta, points, clusters: parsed, promises: [] }
}

const NOW = new Date('2026-12-16T12:00:00Z')

describe('buildRebuttalExport', () => {
  it('writes every reply with its characters against the limit', () => {
    const built = buildRebuttalExport(
      bundle([
        { id: 'C1', points: ['R1-W1'], response: 'We added 20 and 100 steps.', status: 'done' },
        { id: 'C2', points: ['R2-W1'], response: 'We compare with ToMe.', status: 'done' }
      ]),
      'markdown',
      NOW
    )
    expect(built).not.toBeNull()
    expect(built?.issues).toEqual([])
    expect(built?.count).toBe(2)
    expect(built?.fileName).toBe('ICLR-2027-rebuttal-replies.md')
    expect(built?.text).toContain('# ICLR 2027 rebuttal')
    expect(built?.text).toContain('ICLR 2027')
    expect(built?.text).toContain('## Reply to Reviewer Xy12 (R1)')
    expect(built?.text).toContain('## Reply to R2')
    expect(built?.text).toContain('We added 20 and 100 steps.')
    expect(built?.text).toMatch(/\/ 5,000 characters/)
    expect(built?.text).not.toContain('Look at these before you post')
  })

  it('flags replies that are not ready, not written or over the limit instead of dropping them', () => {
    const long = 'x'.repeat(260)
    const built = buildRebuttalExport(
      bundle(
        [
          { id: 'C1', points: ['R1-W1'], response: long, status: 'drafting' },
          { id: 'C2', points: ['R2-W1'], response: '', status: 'todo' }
        ],
        200
      ),
      'markdown',
      NOW
    )
    expect(built?.issues.map((issue) => issue.target)).toEqual(['R1', 'R2'])
    const [first, second] = built?.issues ?? []
    expect(first.overBy).toBeGreaterThan(0)
    expect(first.notReady).toEqual(['A1'])
    expect(second.missing).toEqual(['R2-W1'])
    expect(built?.text).toContain('Look at these before you post')
    expect(built?.text).toContain('characters over the limit')
    expect(built?.text).toContain('not marked Ready: A1')
    expect(built?.text).toContain('## Reply to R2')
    const lines = rebuttalExportIssueLines(built?.issues ?? [])
    expect(lines).toHaveLength(2)
  })

  it('puts a shared answer in the general response first', () => {
    const built = buildRebuttalExport(
      bundle([
        {
          id: 'C1',
          points: ['R1-W1', 'R2-W1'],
          response: 'Both reviewers asked for more baselines.',
          status: 'done'
        }
      ]),
      'markdown',
      NOW
    )
    expect(built?.count).toBe(3)
    const text = built?.text ?? ''
    expect(text.indexOf('## General response')).toBeGreaterThan(-1)
    expect(text.indexOf('## General response')).toBeLessThan(
      text.indexOf('## Reply to Reviewer Xy12')
    )
  })

  it('uses plain separators in text format, with the reply text unchanged', () => {
    const built = buildRebuttalExport(
      bundle([
        { id: 'C1', points: ['R1-W1'], response: 'Answer one.', status: 'done' },
        { id: 'C2', points: ['R2-W1'], response: 'Answer two.', status: 'done' }
      ]),
      'text',
      NOW
    )
    expect(built?.fileName).toBe('ICLR-2027-rebuttal-replies.txt')
    expect(built?.text).not.toContain('## ')
    expect(built?.text).toContain('====')
    expect(built?.text).toContain('Answer one.')
  })

  it('follows the venue preset: no character limit for a PDF venue, a per-comment cap for ICLR', () => {
    const long = [
      { id: 'C1', points: ['R1-W1'], response: 'x'.repeat(6000), status: 'done' as const },
      { id: 'C2', points: ['R2-W1'], response: 'We compare with ToMe.', status: 'done' as const }
    ]
    const pdf = buildRebuttalExport(bundle(long, 5000, 'cvf'), 'markdown', NOW)
    expect(pdf?.issues).toEqual([])
    expect(pdf?.text).toMatch(/_6,\d{3} characters_/)
    const iclr = buildRebuttalExport(bundle(long, 5000, 'iclr'), 'markdown', NOW)
    expect(iclr?.issues).toEqual([])
    expect(iclr?.text).toContain('up to 5,000 per comment')
    const neurips = buildRebuttalExport(bundle(long, 5000, 'neurips'), 'markdown', NOW)
    expect(neurips?.text).toMatch(/\/ 10,000 characters/)
  })

  it('has nothing to export when no reply is written', () => {
    const empty = { ...bundle([]), points: [], clusters: [] }
    expect(buildRebuttalExport(empty, 'markdown', NOW)).toBeNull()
  })
})

describe('rebuttalExportFileName', () => {
  it('is safe on every platform', () => {
    expect(rebuttalExportFileName('ICLR 2027 / round 1?', 'markdown')).toBe(
      'ICLR-2027-round-1-replies.md'
    )
    expect(rebuttalExportFileName('', 'text')).toBe('rebuttal-replies.txt')
  })
})
