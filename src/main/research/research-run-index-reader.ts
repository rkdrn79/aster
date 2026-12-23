// The Run index's reader lives with the harness, so the desktop, orcad and the CLI share one
// implementation (src/research-harness/research-run-index-reader.mjs).
export {
  CachedCatalogReader,
  MISSING,
  RACY_MS,
  RUN_INDEX_TERMINAL_RECHECK_MS,
  RUN_INDEX_YIELD_EVERY,
  realRunIndexClock,
  signatureOf,
  type RunIndexClock
} from '../../research-harness/research-run-index-reader.mjs'
