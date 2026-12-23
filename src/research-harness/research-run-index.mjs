import { lstat } from 'node:fs/promises'
import path from 'node:path'
import { catalogPath, readCatalog, setSharedCatalogRead } from './research-catalog.mjs'
import { ASTER_DIRECTORY } from './research-layout.mjs'
import {
  CachedCatalogReader,
  MISSING,
  RACY_MS,
  realRunIndexClock,
  signatureOf
} from './research-run-index-reader.mjs'
import { loadRunIndexRecords, saveRunIndexRecords } from './research-run-index-store.mjs'
import { readRunManifest } from './research-run-manifest.mjs'

// Why a per-project index: a catalog read scans every run.json, and a project with thousands of
// Runs made each read cost ~150 ms of CPU. Several polls a second pinned orcad's main thread, and
// harness commands that resolve a Run per claim rescanned the project dozens of times per call.
// The desktop and orcad keep it in memory; the CLI also keeps it on disk between processes
// (research-run-index-store.mjs). See research-run-index-reader.mjs for what is kept.

let clock = realRunIndexClock
/** Whether indexes start from, and can be saved to, `.aster/local/run-index.json`. */
let persistent = false

const indexes = new Map()
const MAX_INDEXED_MANIFEST_BYTES = 1024 * 1024

function projectIndex(project) {
  let index = indexes.get(project)
  if (!index) {
    index = {
      reader: new CachedCatalogReader(clock),
      inflight: null,
      last: null,
      loaded: persistent ? null : Promise.resolve()
    }
    indexes.set(project, index)
  }
  return index
}

/** project.json's own fields: what a catalog holds besides the scanned folders. */
function storedPart(catalog) {
  return catalog && typeof catalog === 'object'
    ? JSON.stringify({ ...catalog, experiments: undefined })
    : String(catalog)
}

/** The stats of project.json and claims.json, which a catalog read takes as they are. */
async function catalogFilesSignature(project, now) {
  const parts = []
  for (const target of [catalogPath(project), path.join(project, ASTER_DIRECTORY, 'claims.json')]) {
    const details = await lstat(target).catch(() => null)
    if (details && now - details.mtimeMs < RACY_MS) {
      return `racy:${now}`
    }
    parts.push(details ? signatureOf(details) : MISSING)
  }
  return parts.join('|')
}

function sameRun(left, right) {
  return (
    left.id === right.id &&
    left.name === right.name &&
    left.manifest === right.manifest &&
    left.metrics === right.metrics &&
    left.log === right.log &&
    left.config === right.config
  )
}

/**
 * The new catalog with every Experiment and Run entry that did not change replaced by the previous
 * object, so readers that memoize per entry (schema checks, summaries) redo only what changed: a
 * sweep adding one Run costs one Run, not the whole Experiment.
 */
function shareUnchanged(previous, next) {
  if (!previous || !Array.isArray(previous.experiments) || !Array.isArray(next?.experiments)) {
    return next
  }
  const before = new Map(previous.experiments.map((experiment) => [experiment.slug, experiment]))
  next.experiments = next.experiments.map((experiment) => {
    const old = before.get(experiment.slug)
    if (!old || old.name !== experiment.name || old.path !== experiment.path) {
      return experiment
    }
    const oldRuns = new Map(old.runs.map((run) => [run.id, run]))
    let same = old.runs.length === experiment.runs.length
    const runs = experiment.runs.map((run, index) => {
      const kept = oldRuns.get(run.id)
      const shared = kept && sameRun(kept, run) ? kept : run
      same &&= shared === old.runs[index]
      return shared
    })
    return same ? old : { ...experiment, runs }
  })
  return next
}

async function scanProject(project, index) {
  const { reader } = index
  const files = await catalogFilesSignature(project, clock.now())
  if (index.last?.files === files) {
    reader.beginPass()
    if (await reader.stillCurrent()) {
      return index.last.catalog
    }
  }
  reader.beginPass()
  let catalog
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
  catalog = shareUnchanged(index.last?.catalog, catalog)
  index.last = { catalog, stored, files }
  return catalog
}

async function loadOnce(project, index) {
  index.loaded ??= loadRunIndexRecords(project).then((records) =>
    index.reader.adoptRecords(records)
  )
  await index.loaded
}

/**
 * The harness catalog of `project` through its index. Callers that arrive while a scan runs share
 * that scan, and while nothing changed it returns the previous catalog object, so callers may
 * memoize what they derive from it. Treat it as read-only.
 */
export function readIndexedCatalog(project) {
  const index = projectIndex(project)
  if (index.inflight) {
    return index.inflight
  }
  const scan = loadOnce(project, index).then(() => scanProject(project, index))
  index.inflight = scan
  void scan.then(
    () => (index.inflight = null),
    () => (index.inflight = null)
  )
  return scan
}

/** run.json (or another record) as the latest scan of `project` read it; null when it did not. */
export function indexedRecord(project, absolutePath, maxBytes) {
  return indexes.get(project)?.reader.cachedRecord(absolutePath, maxBytes) ?? null
}

/**
 * A Run's run.json as the latest catalog read of `project` found it (the index's own object: read
 * it, never change it), else from disk. Call it after `readCatalogView(project)`.
 */
export async function readIndexedRunManifest(project, paths) {
  return (
    indexedRecord(project, paths.manifest, MAX_INDEXED_MANIFEST_BYTES)?.value ??
    readRunManifest(paths)
  )
}

/** The last pass's disk work for `project`, for tests and the benchmark. */
export function runIndexStats(project) {
  return indexes.get(project)?.reader.stats ?? null
}

/**
 * Serves harness code this process runs (findings, claims audits, Run summaries and the rest) from
 * the index too. `readCatalog` callers get their own copy, since they may change what they read;
 * `readCatalogView` callers share the index's object. `persist` starts each project's index from
 * its on-disk copy, and `flushRunIndexes` saves it again (the CLI; long-lived hosts keep memory).
 */
export function installRunIndexForHarness({ persist = false } = {}) {
  persistent = persist
  setSharedCatalogRead(
    async (project) => structuredClone(await readIndexedCatalog(project)),
    (project) => readIndexedCatalog(project)
  )
}

/** Saves every persistent index whose records changed since it was loaded or last saved. */
export async function flushRunIndexes() {
  if (!persistent) {
    return
  }
  for (const [project, index] of indexes) {
    if (index.reader.dirty && index.last) {
      index.reader.dirty = false
      await saveRunIndexRecords(project, index.reader.persistedRecords())
    }
  }
}

/** Test seam: forgets every index, and sets the clock the next ones use. */
export function resetRunIndexesForTests(testClock = realRunIndexClock) {
  indexes.clear()
  clock = testClock
}
