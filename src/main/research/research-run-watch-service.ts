import {
  researchRunManifestSchema,
  type ResearchRunManifest
} from '../../shared/research/research-run-manifest'
import {
  isResearchJobWatch,
  type ResearchJobWatch,
  type ResearchRunWatch,
  type ResearchWatch
} from '../../shared/research/research-run-watch'
import type { ResearchSlurmRunLink } from '../../shared/research/research-slurm-run-links'
import { isParkedResearchWatchEvent } from '../../shared/research/research-watch-parked'
import {
  normalizeResearchWatchWakeMode,
  RESEARCH_WATCH_BATCH_LIMITS,
  type ResearchWatchWakeMode
} from '../../shared/research/research-watch-wake-mode'
import {
  readResearchRunFiles,
  type ResearchRunFileStat,
  type ResearchRunFilesRead
} from './research-run-files'
import { advanceResearchJobWatch, readResearchJobCheck } from './research-job-watch-check'
import { advanceResearchRunWatch, researchWatchLocation } from './research-run-watch-advance'
import type { ResearchWatchRuntime } from './research-run-watch-delivery'
import { researchWatchGapSinceLastPass } from './research-run-watch-heartbeat'
import { researchWatchNeedsDelivery } from './research-watch-event-delivery'
import {
  deliverResearchWatches,
  releaseHeldResearchWatchEvents,
  triggeredResearchSweepWatchIds,
  type ResearchWatchWakeSelector
} from './research-watch-batch-delivery'
import { readResearchRunWatches, updateResearchRunWatches } from './research-run-watch-store'
import {
  abandonResearchWatchPassEdits,
  applyResearchWatchPassEdits,
  queueResearchWatchPassEdit,
  takeResearchWatchPassEdits,
  type ResearchWatchPassEdit
} from './research-watch-pass-edits'
import { latestSlurmLinkForRun, readResearchSlurmRunLinks } from './research-slurm-run-links'

const TICK_MS = 15_000
/** SSH reads stay at the SLURM tracker's pace; local reads are stat-gated and cheap. */
const REMOTE_CHECK_MS = 60_000
const REMOTE_FAILURE_BACKOFF_MS = 5 * 60_000
const LOCAL_READ_BYTES = 1024 * 1024
const REMOTE_READ_BYTES = 256 * 1024
const ENDED_RETENTION_MS = 7 * 24 * 60 * 60_000
/** A queued job moves the stall clock every pass; that alone is saved this often. */
const PROGRESS_ONLY_SAVE_MS = 5 * 60_000

type ManifestFacts = {
  stat: ResearchRunFileStat
  manifest: ResearchRunManifest | null
}

/** Parsed run.json per watch, so an unchanged local file is not re-read every pass. */
const manifestByWatch = new Map<string, ManifestFacts>()
const lastCheckAtByWatch = new Map<string, number>()
const remoteRetryAtByWatch = new Map<string, number>()
const progressAtByWatch = new Map<string, string>()

/** The newer stall clock of the saved watch and this process's unsaved one. */
function withLiveProgress<W extends ResearchWatch>(watch: W): W {
  const live = progressAtByWatch.get(watch.id)
  return live && live > watch.lastProgressAt ? { ...watch, lastProgressAt: live } : watch
}

function worthSaving(next: ResearchWatch, saved: ResearchWatch): boolean {
  if (
    JSON.stringify({ ...next, lastProgressAt: '' }) !==
    JSON.stringify({ ...saved, lastProgressAt: '' })
  ) {
    return true
  }
  return Date.parse(next.lastProgressAt) - Date.parse(saved.lastProgressAt) >= PROGRESS_ONLY_SAVE_MS
}

export function researchWatchLastCheckedAt(watchId: string): string | null {
  const at = lastCheckAtByWatch.get(watchId)
  return at === undefined ? null : new Date(at).toISOString()
}

function manifestFacts(watchId: string, read: ResearchRunFilesRead): ResearchRunManifest | null {
  const manifest = read.manifest
  if (!manifest) {
    manifestByWatch.delete(watchId)
    return null
  }
  if (manifest.content === null) {
    return manifestByWatch.get(watchId)?.manifest ?? null
  }
  let parsed: ResearchRunManifest | null = null
  try {
    const result = researchRunManifestSchema.safeParse(JSON.parse(manifest.content))
    parsed = result.success ? result.data : null
  } catch {
    parsed = null
  }
  manifestByWatch.set(watchId, { stat: manifest.stat, manifest: parsed })
  return parsed
}

/** Where the watched thing lives: an SSH target id, or null for this runtime's host. */
export function researchWatchTargetId(watch: ResearchWatch): string | null {
  return isResearchJobWatch(watch) ? watch.job.targetId : watch.run.targetId
}

/** Active job watches on this host keep a managed orcad from idling out under them. */
let activeWatchCount = 0
export function researchWatchesKeepHostBusy(): boolean {
  return activeWatchCount > 0
}

function checkDue(watch: ResearchWatch, nowMs: number): boolean {
  if (watch.state !== 'active') {
    return false
  }
  if (researchWatchTargetId(watch) === null) {
    return true
  }
  const lastCheck = lastCheckAtByWatch.get(watch.id) ?? 0
  return nowMs - lastCheck >= REMOTE_CHECK_MS && (remoteRetryAtByWatch.get(watch.id) ?? 0) <= nowMs
}

async function checkJobWatch(
  watch: ResearchJobWatch,
  now: Date,
  catchUp: boolean
): Promise<ResearchJobWatch> {
  const result = await readResearchJobCheck(watch)
  lastCheckAtByWatch.set(watch.id, now.getTime())
  if (!result.ok) {
    if (watch.job.targetId !== null) {
      remoteRetryAtByWatch.set(watch.id, now.getTime() + REMOTE_FAILURE_BACKOFF_MS)
    }
    return { ...watch, lastError: result.message.slice(0, 500) }
  }
  remoteRetryAtByWatch.delete(watch.id)
  return advanceResearchJobWatch(watch, result.read, result.maxBytes, now.toISOString(), {
    catchUp
  })
}

function checkWatch(
  watch: ResearchWatch,
  links: readonly ResearchSlurmRunLink[],
  now: Date,
  catchUp: boolean
): Promise<ResearchWatch> {
  return isResearchJobWatch(watch)
    ? checkJobWatch(watch, now, catchUp)
    : checkRunWatch(watch, links, now, catchUp)
}

async function checkRunWatch(
  watch: ResearchRunWatch,
  links: readonly ResearchSlurmRunLink[],
  now: Date,
  catchUp: boolean
): Promise<ResearchRunWatch> {
  const location = researchWatchLocation(watch)
  const remote = location.targetId !== null
  const result = await readResearchRunFiles(location, {
    metricsFrom: watch.metricsCursor.offset,
    logFrom: watch.logCursor.offset,
    maxBytes: remote ? REMOTE_READ_BYTES : LOCAL_READ_BYTES,
    manifestKnown: manifestByWatch.get(watch.id)?.stat ?? null
  })
  lastCheckAtByWatch.set(watch.id, now.getTime())
  if (!result.ok) {
    if (remote) {
      remoteRetryAtByWatch.set(watch.id, now.getTime() + REMOTE_FAILURE_BACKOFF_MS)
    }
    return { ...watch, lastError: result.message.slice(0, 500) }
  }
  remoteRetryAtByWatch.delete(watch.id)
  const manifest = manifestFacts(watch.id, result.read)
  return advanceResearchRunWatch(
    watch,
    result.read,
    manifest,
    latestSlurmLinkForRun(links, location),
    now.toISOString(),
    { catchUp }
  )
}

let runtimeGetter: () => ResearchWatchRuntime | null = () => null
let wakeModeGetter: () => ResearchWatchWakeMode | undefined = () => undefined
let tickTimer: ReturnType<typeof setInterval> | null = null
let running: Promise<void> | null = null
let rerun: Promise<void> | null = null

/**
 * Asks the next pass to change existing watches (see research-watch-pass-edits.ts). Resolves once
 * that pass is over, its wake-ups tried and saved, with the edit's count.
 */
export function editResearchWatchesInNextPass(edit: ResearchWatchPassEdit): Promise<number> {
  const counted = queueResearchWatchPassEdit(edit)
  return runResearchRunWatchPass().then(() => counted)
}

/** `research watch wake`: releases held events in the next pass; resolves with how many went. */
export function wakeResearchWatchesNow(selector: ResearchWatchWakeSelector): Promise<number> {
  return editResearchWatchesInNextPass((watches) => {
    const result = releaseHeldResearchWatchEvents(watches, selector)
    return { watches: result.watches, count: result.released }
  })
}

/** One pass at a time; a request during a pass gets one more pass after it, and awaits it. */
export function runResearchRunWatchPass(now?: Date): Promise<void> {
  if (running) {
    rerun ??= running.then(() => {
      rerun = null
      return runResearchRunWatchPass()
    })
    return rerun
  }
  const pass = watchPass(now ?? new Date()).finally(() => {
    if (running === pass) {
      running = null
    }
  })
  running = pass
  return pass
}

/** Due checks, then deliveries; persisted in one serialized update. */
async function watchPass(now: Date): Promise<void> {
  const edits = takeResearchWatchPassEdits()
  try {
    const nowMs = now.getTime()
    const gapMs = await researchWatchGapSinceLastPass(nowMs)
    const mode = normalizeResearchWatchWakeMode(wakeModeGetter())
    // Why batch only: "wake right away" asks for the old behaviour, after downtime too.
    const catchUp =
      mode === 'batch' && gapMs !== null && gapMs >= RESEARCH_WATCH_BATCH_LIMITS.catchUpGapMs
    let watches = (await readResearchRunWatches()).watches
    const original = new Map(watches.map((watch) => [watch.id, watch]))
    const applied = applyResearchWatchPassEdits(watches, edits)
    watches = applied.watches
    const { edited } = applied
    activeWatchCount = watches.filter((watch) => watch.state === 'active').length
    const sweeping = triggeredResearchSweepWatchIds(watches)
    const due = watches.filter(
      (watch) =>
        checkDue(watch, nowMs) || researchWatchNeedsDelivery(watch, now) || sweeping.has(watch.id)
    )
    if (!due.length && !watches.some((watch) => watch.endedAt) && !edited) {
      return
    }
    const links = due.some((watch) => watch.state === 'active' && !isResearchJobWatch(watch))
      ? ((await readResearchSlurmRunLinks().catch(() => null))?.links ?? [])
      : []
    const checkedById = new Map<string, ResearchWatch>()
    for (const watch of due) {
      checkedById.set(
        watch.id,
        checkDue(watch, nowMs)
          ? await checkWatch(withLiveProgress(watch), links, now, catchUp)
          : watch
      )
    }
    const merged = watches.map((watch) => checkedById.get(watch.id) ?? watch)
    const delivery = due.length
      ? await deliverResearchWatches(runtimeGetter(), merged, now, { mode, catchUp })
      : { watches: merged, cancelledIds: [] }
    for (const id of delivery.cancelledIds) {
      forgetResearchWatchCaches(id)
    }
    const patches = new Map<string, ResearchWatch>()
    for (const next of delivery.watches) {
      if (checkedById.has(next.id)) {
        progressAtByWatch.set(next.id, next.lastProgressAt)
      }
      const saved = original.get(next.id)
      if (saved && worthSaving(next, saved)) {
        patches.set(next.id, next)
      }
    }
    const retainAfter = nowMs - ENDED_RETENTION_MS
    // A parked wake-up keeps its watch: the person may still send it (it expires on its own).
    const stale = (watch: ResearchWatch): boolean =>
      Boolean(
        watch.endedAt &&
        Date.parse(watch.endedAt) < retainAfter &&
        !researchWatchNeedsDelivery(watch, now) &&
        !watch.fired.some(isParkedResearchWatchEvent)
      )
    if (!patches.size && !watches.some(stale)) {
      return
    }
    await updateResearchRunWatches((current) => ({
      ...current,
      watches: current.watches
        // A watch cancelled during this pass keeps its cancellation.
        .map((watch) => (watch.state === 'cancelled' ? watch : (patches.get(watch.id) ?? watch)))
        .filter((watch) => !stale(watch))
    }))
  } catch (error) {
    console.warn('[research-watch] pass failed', error)
  } finally {
    abandonResearchWatchPassEdits(edits)
  }
}

export type ResearchWatchServiceOptions = {
  /** The "When jobs end" setting of the host this service runs on; read at every pass. */
  getWakeMode?: () => ResearchWatchWakeMode | undefined
}

/** Starts the watcher; persisted watches resume after a restart. */
export function startResearchRunWatchService(
  getRuntime: () => ResearchWatchRuntime | null,
  options: ResearchWatchServiceOptions = {}
): void {
  runtimeGetter = getRuntime
  wakeModeGetter = options.getWakeMode ?? (() => undefined)
  if (tickTimer) {
    return
  }
  tickTimer = setInterval(() => void runResearchRunWatchPass(), TICK_MS)
  tickTimer.unref?.()
  void runResearchRunWatchPass()
}

export function forgetResearchWatchCaches(watchId: string): void {
  manifestByWatch.delete(watchId)
  lastCheckAtByWatch.delete(watchId)
  remoteRetryAtByWatch.delete(watchId)
  progressAtByWatch.delete(watchId)
}
