import {
  indexedRecord,
  installRunIndexForHarness,
  readIndexedCatalog,
  resetRunIndexesForTests,
  runIndexStats
} from '../../research-harness/research-run-index.mjs'
import type { RunIndexClock } from '../../research-harness/research-run-index-reader.mjs'

// The desktop's and orcad's Run index: the harness's own (research-run-index.mjs), kept in memory.
// Why here too: main-process code reads the catalog through these names.

export { indexedRecord, readIndexedCatalog, runIndexStats }

/**
 * Serves harness code this process runs (findings, claims audits, Run summaries and the rest) from
 * the index too. Each `readCatalog` caller gets its own copy, since harness code may change it.
 */
export function installResearchRunIndexForHarness(): void {
  installRunIndexForHarness()
}

/** Test seam: forgets every index, and sets the clock the next ones use. */
export function resetResearchRunIndexesForTests(testClock?: RunIndexClock): void {
  resetRunIndexesForTests(testClock)
}
