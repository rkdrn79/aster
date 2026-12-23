import { lstat, readdir, readFile, stat } from 'node:fs/promises'
import { catalogFileReader } from './research-catalog.mjs'

// The Run index's reader (research-run-index.mjs): it re-reads a file only when its stat changed,
// lists a folder again only when its mtime moved, leaves finished Runs alone between slow
// rechecks, and yields to the event loop as it goes. The desktop, orcad and the CLI share it.

/** Reader calls between yields to the event loop during a scan. */
export const RUN_INDEX_YIELD_EVERY = 50
/** A finished Run's run.json is not looked at again for this long. */
export const RUN_INDEX_TERMINAL_RECHECK_MS = 60_000
/** A file or folder changed this recently may change again within one mtime tick, so it is
 *  checked again next time even when its stat looks the same. */
export const RACY_MS = 2_000
const MAX_RECORD_BYTES = 1024 * 1024
const TERMINAL_STATES = new Set(['succeeded', 'failed', 'cancelled'])
export const MISSING = 'missing'

export const realRunIndexClock = {
  now: () => Date.now(),
  yieldToLoop: () => new Promise((resolve) => setImmediate(resolve))
}

/** inode, size, mtime and ctime: a rewrite in place or an atomic replace both change it. */
export function signatureOf(details) {
  return `${details.ino}:${details.size}:${details.mtimeMs}:${details.ctimeMs}`
}

function isJsonObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isTerminal(read) {
  const execution = read.value?.execution
  const state =
    execution && typeof execution === 'object' ? Reflect.get(execution, 'state') : undefined
  return typeof state === 'string' && TERMINAL_STATES.has(state)
}

function sameNames(left, right) {
  return left.length === right.length && left.every((name, index) => name === right[index])
}

function recordSignature(details) {
  return details?.isFile() && !details.isSymbolicLink() ? signatureOf(details) : MISSING
}

/** A catalog reader that remembers what it read; one per project. */
export class CachedCatalogReader {
  records = new Map()
  listings = new Map()
  flags = new Map()
  pass = 0
  calls = 0
  /** Disk reads and stats in the last pass, for tests and the benchmark. */
  stats = { reads: 0, stats: 0, listings: 0 }
  /** Whether the last pass saw anything new, gone or rewritten. */
  changed = true
  /** Whether a record was read or dropped since the last `takeDirty`, for persisting. */
  dirty = false

  constructor(clock = realRunIndexClock) {
    this.clock = clock
  }

  beginPass() {
    this.pass += 1
    this.stats = { reads: 0, stats: 0, listings: 0 }
    this.changed = false
  }

  /** Forgets what the pass did not touch: Runs and Experiments that were removed. */
  endPass() {
    for (const cache of [this.records, this.listings, this.flags]) {
      for (const [key, entry] of cache) {
        if (entry.pass !== this.pass) {
          cache.delete(key)
          this.changed = true
          this.dirty ||= cache === this.records
        }
      }
    }
  }

  /** The record a scan just read, when it is a JSON object of at most `maxBytes`. */
  cachedRecord(target, maxBytes) {
    const entry = this.records.get(target)
    return entry?.read.value && entry.size <= maxBytes
      ? { value: entry.read.value, size: entry.size, signature: entry.signature }
      : null
  }

  /** A yield to the event loop every RUN_INDEX_YIELD_EVERY calls, else null (no await needed:
   *  a scan of thousands of cached Runs spent much of its time on these promises). */
  tick() {
    this.calls += 1
    return this.calls % RUN_INDEX_YIELD_EVERY === 0 ? this.clock.yieldToLoop() : null
  }

  isRacy(details, now) {
    return now - details.mtimeMs < RACY_MS
  }

  async subdirectories(target) {
    const pause = this.tick()
    if (pause) {
      await pause
    }
    this.stats.stats += 1
    const details = await stat(target).catch(() => null)
    if (!details?.isDirectory()) {
      this.changed ||= this.listings.delete(target)
      return catalogFileReader.subdirectories(target)
    }
    const signature = signatureOf(details)
    const cached = this.listings.get(target)
    if (cached && cached.signature === signature && !cached.racy) {
      cached.pass = this.pass
      return cached.names
    }
    this.stats.listings += 1
    const entries = await readdir(target, { withFileTypes: true })
    const names = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    const racy = this.isRacy(details, this.clock.now())
    // Why compare: a folder that keeps changing (a sweep adding Runs) is listed again on every
    // pass, and the same names must not count as a change that rebuilds every reader's view.
    if (cached && sameNames(cached.names, names)) {
      Object.assign(cached, { signature, racy, pass: this.pass })
      return cached.names
    }
    this.changed = true
    this.listings.set(target, { signature, names, racy, pass: this.pass })
    return names
  }

  async readRecord(target) {
    const pause = this.tick()
    if (pause) {
      await pause
    }
    const now = this.clock.now()
    const cached = this.records.get(target)
    if (
      cached?.terminal &&
      !cached.racy &&
      now - cached.checkedAt < RUN_INDEX_TERMINAL_RECHECK_MS
    ) {
      cached.pass = this.pass
      return cached.read
    }
    this.stats.stats += 1
    const details = await lstat(target).catch(() => null)
    // Why keep a missing file too: a Run folder made before its run.json is checked again for it.
    const signature = recordSignature(details)
    if (cached && cached.signature === signature && !cached.racy) {
      cached.checkedAt = now
      cached.pass = this.pass
      return cached.read
    }
    const read =
      details && signature !== MISSING
        ? await this.parse(target, details)
        : { error: 'missing or not a regular file' }
    this.changed = true
    this.dirty = true
    this.records.set(target, {
      signature,
      read,
      size: details?.size ?? 0,
      terminal: isTerminal(read),
      checkedAt: now,
      racy: details !== null && signature !== MISSING && this.isRacy(details, now),
      pass: this.pass
    })
    return read
  }

  /**
   * Whether every folder and record the last pass used still looks the same, with the fewest
   * stats: a finished Run is skipped until its recheck is due, which then takes a full pass.
   */
  async stillCurrent() {
    const now = this.clock.now()
    for (const [target, listing] of this.listings) {
      const pause = this.tick()
      if (pause) {
        await pause
      }
      this.stats.stats += 1
      const details = listing.racy ? null : await stat(target).catch(() => null)
      if (!details || signatureOf(details) !== listing.signature) {
        return false
      }
    }
    for (const [target, record] of this.records) {
      const pause = this.tick()
      if (pause) {
        await pause
      }
      if (
        record.racy ||
        (record.terminal && now - record.checkedAt >= RUN_INDEX_TERMINAL_RECHECK_MS)
      ) {
        return false
      }
      if (record.terminal) {
        continue
      }
      this.stats.stats += 1
      const details = await lstat(target).catch(() => null)
      if (recordSignature(details) !== record.signature) {
        return false
      }
      record.checkedAt = now
    }
    for (const flag of this.flags.values()) {
      if (now - flag.checkedAt >= RUN_INDEX_TERMINAL_RECHECK_MS) {
        return false
      }
    }
    return true
  }

  async parse(target, details) {
    if (details.size > MAX_RECORD_BYTES) {
      return { error: 'larger than 1 MiB' }
    }
    this.stats.reads += 1
    try {
      const value = JSON.parse(await readFile(target, 'utf8'))
      return isJsonObject(value) ? { value } : { error: 'not a JSON object' }
    } catch (error) {
      return { error: `invalid JSON: ${error instanceof Error ? error.message : String(error)}` }
    }
  }

  async isRegularFile(target) {
    const pause = this.tick()
    if (pause) {
      await pause
    }
    const now = this.clock.now()
    const cached = this.flags.get(target)
    if (cached && now - cached.checkedAt < RUN_INDEX_TERMINAL_RECHECK_MS) {
      cached.pass = this.pass
      return cached.exists
    }
    this.stats.stats += 1
    const exists = await catalogFileReader.isRegularFile(target)
    this.changed ||= cached?.exists !== exists
    this.flags.set(target, { exists, checkedAt: now, pass: this.pass })
    return exists
  }

  /** The settled records, for the on-disk copy: a racy one is left out, so it is read again. */
  persistedRecords() {
    const records = []
    for (const [target, record] of this.records) {
      if (!record.racy && record.signature !== MISSING) {
        records.push([
          target,
          { signature: record.signature, size: record.size, read: record.read }
        ])
      }
    }
    return records
  }

  /**
   * Records another process read, as a starting point: each is still stat'ed once before use
   * (`checkedAt` 0), and re-read only when its stat changed.
   */
  adoptRecords(records) {
    for (const [target, record] of records) {
      if (!this.records.has(target)) {
        this.records.set(target, {
          ...record,
          terminal: isTerminal(record.read),
          checkedAt: 0,
          racy: false,
          pass: -1
        })
      }
    }
  }
}
