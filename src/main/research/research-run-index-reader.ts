import type { Stats } from 'node:fs'
import { lstat, readdir, readFile, stat } from 'node:fs/promises'
import {
  catalogFileReader,
  type CatalogFileReader,
  type CatalogRecordRead
} from '../../research-harness/research-catalog.mjs'

// The Run index's reader (research-run-index.ts): it re-reads a file only when its stat changed,
// lists a folder again only when its mtime moved, leaves finished Runs alone between slow
// rechecks, and yields to the event loop as it goes.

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

type CachedRecord = {
  signature: string
  read: CatalogRecordRead
  size: number
  terminal: boolean
  checkedAt: number
  racy: boolean
  pass: number
}

type CachedListing = { signature: string; names: string[]; racy: boolean; pass: number }
type CachedFlag = { exists: boolean; checkedAt: number; pass: number }

export type RunIndexClock = { now: () => number; yieldToLoop: () => Promise<void> }

export const realRunIndexClock: RunIndexClock = {
  now: () => Date.now(),
  yieldToLoop: () => new Promise<void>((resolve) => setImmediate(resolve))
}

export function signatureOf(details: Stats): string {
  return `${details.ino}:${details.size}:${details.mtimeMs}:${details.ctimeMs}`
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isTerminal(read: CatalogRecordRead): boolean {
  const execution = read.value?.execution
  const state =
    execution && typeof execution === 'object' ? Reflect.get(execution, 'state') : undefined
  return typeof state === 'string' && TERMINAL_STATES.has(state)
}

/** A catalog reader that remembers what it read; one per project. */
export class CachedCatalogReader implements CatalogFileReader {
  private readonly records = new Map<string, CachedRecord>()
  private readonly listings = new Map<string, CachedListing>()
  private readonly flags = new Map<string, CachedFlag>()
  private pass = 0
  private calls = 0
  /** Disk reads and stats in the last pass, for tests and the benchmark. */
  stats = { reads: 0, stats: 0, listings: 0 }
  /** Whether the last pass saw anything new, gone or rewritten. */
  changed = true

  constructor(private readonly clock: RunIndexClock) {}

  beginPass(): void {
    this.pass += 1
    this.stats = { reads: 0, stats: 0, listings: 0 }
    this.changed = false
  }

  /** Forgets what the pass did not touch: Runs and Experiments that were removed. */
  endPass(): void {
    for (const cache of [this.records, this.listings, this.flags]) {
      for (const [key, entry] of cache) {
        if (entry.pass !== this.pass) {
          cache.delete(key)
          this.changed = true
        }
      }
    }
  }

  /** The record a scan just read, when it is a JSON object of at most `maxBytes`. */
  cachedRecord(
    target: string,
    maxBytes: number
  ): { value: Record<string, unknown>; size: number } | null {
    const entry = this.records.get(target)
    return entry?.read.value && entry.size <= maxBytes
      ? { value: entry.read.value, size: entry.size }
      : null
  }

  private async tick(): Promise<void> {
    this.calls += 1
    if (this.calls % RUN_INDEX_YIELD_EVERY === 0) {
      await this.clock.yieldToLoop()
    }
  }

  private isRacy(details: Stats, now: number): boolean {
    return now - details.mtimeMs < RACY_MS
  }

  async subdirectories(target: string): Promise<string[]> {
    await this.tick()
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
    this.changed = true
    const entries = await readdir(target, { withFileTypes: true })
    const names = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    const racy = this.isRacy(details, this.clock.now())
    this.listings.set(target, { signature, names, racy, pass: this.pass })
    return names
  }

  async readRecord(target: string): Promise<CatalogRecordRead> {
    await this.tick()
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
    const signature =
      details?.isFile() && !details.isSymbolicLink() ? signatureOf(details) : MISSING
    if (cached && cached.signature === signature && !cached.racy) {
      cached.checkedAt = now
      cached.pass = this.pass
      return cached.read
    }
    const read: CatalogRecordRead =
      details && signature !== MISSING
        ? await this.parse(target, details)
        : { error: 'missing or not a regular file' }
    this.changed = true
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
  async stillCurrent(): Promise<boolean> {
    const now = this.clock.now()
    for (const [target, listing] of this.listings) {
      await this.tick()
      this.stats.stats += 1
      const details = listing.racy ? null : await stat(target).catch(() => null)
      if (!details || signatureOf(details) !== listing.signature) {
        return false
      }
    }
    for (const [target, record] of this.records) {
      await this.tick()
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
      const signature =
        details?.isFile() && !details.isSymbolicLink() ? signatureOf(details) : MISSING
      if (signature !== record.signature) {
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

  private async parse(target: string, details: Stats): Promise<CatalogRecordRead> {
    if (details.size > MAX_RECORD_BYTES) {
      return { error: 'larger than 1 MiB' }
    }
    this.stats.reads += 1
    try {
      const value: unknown = JSON.parse(await readFile(target, 'utf8'))
      return isJsonObject(value) ? { value } : { error: 'not a JSON object' }
    } catch (error) {
      return { error: `invalid JSON: ${error instanceof Error ? error.message : String(error)}` }
    }
  }

  async isRegularFile(target: string): Promise<boolean> {
    await this.tick()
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
}
