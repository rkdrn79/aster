import type { PersistedRunIndexRecord } from './research-run-index-reader.mjs'

export const RUN_INDEX_FILE_VERSION: number
export function runIndexFile(project: string): string
export function loadRunIndexRecords(project: string): Promise<[string, PersistedRunIndexRecord][]>
export function saveRunIndexRecords(
  project: string,
  records: [string, PersistedRunIndexRecord][]
): Promise<boolean>
