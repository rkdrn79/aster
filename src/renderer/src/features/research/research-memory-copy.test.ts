import { describe, expect, it } from 'vitest'
import type { ResearchMemoryRecord } from '../../../../shared/research/research-memory'
import {
  memoryRecordMarkdown,
  memoryRecordMatches,
  memoryRecordsMarkdown
} from './research-memory-copy'

function record(overrides: Partial<ResearchMemoryRecord> = {}): ResearchMemoryRecord {
  return {
    id: 'mem-7',
    revision: 1,
    type: 'dead-end',
    summary: 'Cosine restarts did not help r8',
    tags: ['lora'],
    scope: { kind: 'experiment', ref: 'lora-rank' },
    source: { kind: 'run', ref: 'lora-rank/seed-1' },
    retention: 'durable',
    state: 'approved',
    pinned: false,
    replaces: null,
    supersededBy: null,
    flags: [],
    createdAt: '2026-12-14T09:00:00.000Z',
    updatedAt: '2026-12-14T09:00:00.000Z',
    refreshedAt: null,
    decision: null,
    retired: null,
    ...overrides
  }
}

describe('memory copy', () => {
  it('writes a record as Markdown with its kind, scope, source and id', () => {
    expect(memoryRecordMarkdown(record())).toBe(
      '**Dead end · Experiment lora-rank**\n\nCosine restarts did not help r8\n\n_From Run lora-rank/seed-1 · mem-7_'
    )
  })

  it('writes a titled document of several records', () => {
    const text = memoryRecordsMarkdown('Project memory', [record(), record({ id: 'mem-8' })])
    expect(text.startsWith('# Project memory\n\n**Dead end')).toBe(true)
    expect(text.match(/\n---\n/g)).toHaveLength(1)
    expect(text.endsWith('mem-8_\n')).toBe(true)
  })

  it('filters by every typed word across the summary, kind, scope, source and tags', () => {
    expect(memoryRecordMatches(record(), '')).toBe(true)
    expect(memoryRecordMatches(record(), 'cosine r8')).toBe(true)
    expect(memoryRecordMatches(record(), 'dead end lora')).toBe(true)
    expect(memoryRecordMatches(record(), 'seed-1')).toBe(true)
    expect(memoryRecordMatches(record(), 'cosine warmup')).toBe(false)
  })
})
