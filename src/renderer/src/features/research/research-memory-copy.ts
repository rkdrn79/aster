import type { ResearchMemoryRecord } from '../../../../shared/research/research-memory'
import { memoryScopeLabel, memorySourceLabel, memoryTypeLabel } from './research-memory-labels'

/** One record as Markdown, for a note or a message: its kind and scope as a heading line. */
export function memoryRecordMarkdown(record: ResearchMemoryRecord): string {
  const heading = [memoryTypeLabel(record.type), memoryScopeLabel(record.scope)].join(' · ')
  return `**${heading}**\n\n${record.summary}\n\n_${memorySourceLabel(record.source)} · ${record.id}_`
}

/** A titled list of records as one Markdown document, in the order given. */
export function memoryRecordsMarkdown(
  title: string,
  records: readonly ResearchMemoryRecord[]
): string {
  return `# ${title}\n\n${records.map(memoryRecordMarkdown).join('\n\n---\n\n')}\n`
}

/** Whether a record answers a typed filter: its words, kind, scope, source or tags. */
export function memoryRecordMatches(record: ResearchMemoryRecord, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) {
    return true
  }
  const haystack = [
    record.summary,
    memoryTypeLabel(record.type),
    memoryScopeLabel(record.scope),
    memorySourceLabel(record.source),
    record.id,
    ...record.tags
  ]
    .join(' ')
    .toLowerCase()
  return words.every((word) => haystack.includes(word))
}
