import { lstat } from 'node:fs/promises'
import path from 'node:path'
import {
  catalogPath,
  readCatalog,
  setSharedCatalogRead
} from '../../research-harness/research-catalog.mjs'
import { ASTER_DIRECTORY } from '../../research-harness/research-layout.mjs'
import {
  CachedCatalogReader,
  MISSING,
  RACY_MS,
  realRunIndexClock,
  signatureOf,
  type RunIndexClock
} from './research-run-index-reader'

// Why a per-project index: a catalog read scans every run.json, and a project with thousands of
// Runs made each read cost ~150 ms of CPU. Several polls a second pinned orcad's main thread and
// starved the transport's heartbeats. See research-run-index-reader.ts for what is kept.

let clock = realRunIndexClock

type ProjectIndex = {
  reader: CachedCatalogReader
  inflight: Promise<unknown> | null
  last: { catalog: unknown; stored: string; files: string } | null
}

const indexes = new Map<string, ProjectIndex>()

function projectIndex(project: string): ProjectIndex {
  let index = indexes.get(project)
  if (!index) {
    index = { reader: new CachedCatalogReader(clock), inflight: null, last: null }
    indexes.set(project, index)
  }
  return index
}

/** project.json's own fields: what a catalog holds besides the scanned folders. */
function storedPart(catalog: unknown): string {
  return catalog && typeof catalog === 'object'
    ? JSON.stringify({ ...catalog, experiments: undefined })
    : String(catalog)
}

/** The stats of project.json and claims.json, which a catalog read takes as they are. */
async function catalogFilesSignature(project: string, now: number): Promise<string> {
  const parts: string[] = []
  for (const target of [catalogPath(project), path.join(project, ASTER_DIRECTORY, 'claims.json')]) {
    const details = await lstat(target).catch(() => null)
    if (details && now - details.mtimeMs < RACY_MS) {
      return `racy:${now}`
    }
    parts.push(details ? signatureOf(details) : MISSING)
  }
  return parts.join('|')
}

async function scanProject(project: string, index: ProjectIndex): Promise<unknown> {
  const { reader } = index
  const files = await catalogFilesSignature(project, clock.now())
  if (index.last?.files === files) {
    reader.beginPass()
    if (await reader.stillCurrent()) {
      return index.last.catalog
    }
  }
  reader.beginPass()
  let catalog: unknown
  try {
    catalog = await readCatalog(project, reader)
  } finally {
    reader.endPass()
  }
  const stored = storedPart(catalog)
  if (!reader.changed && index.last?.stored === stored) {
    index.last.files = files
    return index.last.catalog
  }
  index.last = { catalog, stored, files }
  return catalog
}

/**
 * The harness catalog of `project` through its index. Callers that arrive while a scan runs share
 * that scan, and while nothing changed it returns the previous catalog object, so callers may
 * memoize what they derive from it. Treat it as read-only.
 */
export function readIndexedCatalog(project: string): Promise<unknown> {
  const index = projectIndex(project)
  if (index.inflight) {
    return index.inflight
  }
  const scan = scanProject(project, index)
  index.inflight = scan
  void scan.then(
    () => (index.inflight = null),
    () => (index.inflight = null)
  )
  return scan
}

/** run.json (or another record) as the latest scan of `project` read it; null when it did not. */
export function indexedRecord(
  project: string,
  absolutePath: string,
  maxBytes: number
): { value: Record<string, unknown>; size: number } | null {
  return indexes.get(project)?.reader.cachedRecord(absolutePath, maxBytes) ?? null
}

/** The last pass's disk work for `project`, for the benchmark. */
export function runIndexStats(project: string): CachedCatalogReader['stats'] | null {
  return indexes.get(project)?.reader.stats ?? null
}

/**
 * Serves harness code this process runs (findings, claims audits, Run summaries and the rest) from
 * the index too. Each caller gets its own copy, since harness code may change what it reads.
 */
export function installResearchRunIndexForHarness(): void {
  setSharedCatalogRead(async (project) => structuredClone(await readIndexedCatalog(project)))
}

/** Test seam: forgets every index, and sets the clock the next ones use. */
export function resetResearchRunIndexesForTests(
  testClock: RunIndexClock = realRunIndexClock
): void {
  indexes.clear()
  clock = testClock
}
