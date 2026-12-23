import type { CachedCatalogReader, RunIndexClock } from './research-run-index-reader.mjs'

/** The catalog of `project` through its Run index; the same object while nothing changed. */
export function readIndexedCatalog(project: string): Promise<unknown>

/** run.json (or another record) as the latest scan of `project` read it; null when it did not. */
export function indexedRecord(
  project: string,
  absolutePath: string,
  maxBytes: number
): { value: Record<string, unknown>; size: number; signature: string } | null

/** run.json from the latest catalog read of `project` (shared, read-only), else from disk. */
export function readIndexedRunManifest(
  project: string,
  paths: { manifest: string }
): Promise<Record<string, unknown>>

export function runIndexStats(project: string): CachedCatalogReader['stats'] | null

/** Serves harness `readCatalog`/`readCatalogView` calls in this process from the Run index. */
export function installRunIndexForHarness(options?: { persist?: boolean }): void

/** Saves each persistent index whose records changed (`.aster/local/run-index.json`). */
export function flushRunIndexes(): Promise<void>

export function resetRunIndexesForTests(clock?: RunIndexClock): void
