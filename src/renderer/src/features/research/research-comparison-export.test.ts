import { describe, expect, it, vi } from 'vitest'

vi.mock('@/i18n/i18n', () => ({
  translate: (_key: string, fallback: string, values?: Record<string, unknown>) =>
    fallback.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? ''))
}))

import type { ComparedRun } from './research-context-packet'
import { runRecord } from './research-experiment-notebook.test-fixture'
import { comparisonCsv, comparisonMarkdown, csvField } from './research-comparison-export'

function entry(
  id: string,
  name: string,
  values: Record<string, number[]>,
  config: Record<string, string> | null = null
): ComparedRun {
  const events = Object.entries(values).flatMap(([metric, series]) =>
    series.map((value, index) => ({ x: (index + 1) * 100, metric, split: 'unspecified', value }))
  )
  return {
    run: runRecord(id, 'succeeded', { name }),
    observation: {
      events,
      metrics: Object.keys(values),
      xLabel: 'step',
      errorRows: 0,
      incompleteLastLine: false,
      observedAt: '2026-10-24T09:00:00Z',
      sourceSize: 1,
      sourceRunId: null,
      sourceAnchor: null,
      csvColumns: null,
      csvSelectedXColumn: null,
      csvSelectedMetricColumns: []
    },
    manifest: null,
    manifestError: null,
    config,
    error: null
  }
}

const base = entry('base', 'Base', { acc: [0.7, 0.8123456], loss: [1.2, 0.5] }, { lr: '0.001' })
const cand = entry(
  'cand',
  'Cand, seed "2"',
  { acc: [0.75, 0.83], loss: [1.1, 0.4] },
  { lr: '0.0003' }
)

describe('csvField', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvField('a,b')).toBe('"a,b"')
    expect(csvField('say "hi"')).toBe('"say ""hi"""')
    expect(csvField('two\nlines')).toBe('"two\nlines"')
  })

  it('keeps a text cell from starting a spreadsheet formula, but not a negative number', () => {
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvField('-cmd')).toBe("'-cmd")
    expect(csvField('-0.5', true)).toBe('-0.5')
  })
})

describe('comparisonCsv', () => {
  it('writes full-precision values, baseline deltas and the settings that differ', () => {
    const csv = comparisonCsv({ entries: [base, cand], baselineId: 'base', summaryMode: 'last' })
    const lines = csv.trimEnd().split('\r\n')
    expect(lines[0]).toBe(
      'metric,summary,unit,Base,"Cand, seed ""2""","Cand, seed ""2"" - baseline"'
    )
    expect(lines[1]).toBe('acc,last,,0.8123456,0.83,0.0176544')
    expect(lines[2]).toBe('loss,last,,0.5,0.4,-0.1')
    expect(lines[3]).toBe('config.lr,,,0.001,0.0003,')
    expect(csv.endsWith('\r\n')).toBe(true)
  })

  it('writes a difference without floating-point noise', () => {
    const a = entry('a', 'A', { acc: [0.8] })
    const b = entry('b', 'B', { acc: [0.75] })
    const csv = comparisonCsv({ entries: [a, b], baselineId: 'a', summaryMode: 'last' })
    expect(csv.trimEnd().split('\r\n')[1]).toBe('acc,last,,0.8,0.75,-0.05')
  })

  it('leaves a missing value empty and skips the delta columns without a baseline', () => {
    const lone = entry('lone', 'Lone', { acc: [0.9] })
    const csv = comparisonCsv({ entries: [base, lone], baselineId: null, summaryMode: 'last' })
    const lines = csv.trimEnd().split('\r\n')
    expect(lines[0]).toBe('metric,summary,unit,Base,Lone')
    expect(lines[2]).toBe('loss,last,,0.5,')
  })
})

describe('comparisonMarkdown', () => {
  it('shows values at the table precision with the difference from the baseline', () => {
    const md = comparisonMarkdown({
      entries: [base, cand],
      baselineId: 'base',
      summaryMode: 'last'
    })
    const lines = md.trimEnd().split('\n')
    expect(lines[0]).toBe('| Metric · last observed | Base (baseline) | Cand, seed "2" |')
    expect(lines[1]).toBe('| --- | ---: | ---: |')
    expect(lines[2]).toBe('| acc | 0.8123 | 0.8300 (+0.0177) |')
    expect(lines[3]).toBe('| loss | 0.5000 | 0.4000 (−0.1000) |')
    expect(lines.slice(4)).toEqual([
      '',
      '| Setting | Base | Cand, seed "2" |',
      '| --- | --- | --- |',
      '| `lr` | 0.001 | 0.0003 |'
    ])
  })

  it('escapes a pipe in a Run name', () => {
    const pipe = entry('pipe', 'a|b', { acc: [0.5] })
    const md = comparisonMarkdown({ entries: [base, pipe], baselineId: null, summaryMode: 'last' })
    expect(md.split('\n')[0]).toContain('a\\|b')
  })
})
