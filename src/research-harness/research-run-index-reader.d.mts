import type { Stats } from 'node:fs'
import type { CatalogFileReader, CatalogRecordRead } from './research-catalog.mjs'

export const RUN_INDEX_YIELD_EVERY: number
export const RUN_INDEX_TERMINAL_RECHECK_MS: number
export const RACY_MS: number
export const MISSING: 'missing'

export type RunIndexClock = { now: () => number; yieldToLoop: () => Promise<void> }
export const realRunIndexClock: RunIndexClock

export function signatureOf(details: Stats): string

/** A record as the on-disk index keeps it. */
export type PersistedRunIndexRecord = { signature: string; size: number; read: CatalogRecordRead }

/** A catalog reader that remembers what it read; one per project. */
export class CachedCatalogReader implements CatalogFileReader {
  constructor(clock?: RunIndexClock)
  stats: { reads: number; stats: number; listings: number }
  changed: boolean
  dirty: boolean
  beginPass(): void
  endPass(): void
  cachedRecord(
    target: string,
    maxBytes: number
  ): { value: Record<string, unknown>; size: number; signature: string } | null
  subdirectories(target: string): Promise<string[]>
  readRecord(target: string): Promise<CatalogRecordRead>
  stillCurrent(): Promise<boolean>
  isRegularFile(target: string): Promise<boolean>
  persistedRecords(): [string, PersistedRunIndexRecord][]
  adoptRecords(records: [string, PersistedRunIndexRecord][]): void
}
