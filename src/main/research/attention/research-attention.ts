import type { ResearchInboxItem } from '../../../shared/research/research-inbox'
import {
  getDesktopBrowserBridgeRegistry,
  isDesktopBrowserBridgeHostEnabled
} from '../../runtime/desktop-browser-bridge/desktop-browser-bridge-registry'
import { researchMirrorStore } from '../mirror/research-mirror-store'
import { auditResearchHostClaims, scanResearchHostClaims } from '../research-host-records-paper'
import type { ResearchProjectRoot } from '../research-project-files'
import { readResearchRunWatches } from '../research-run-watch-store'
import { researchWatchOwnerChatName } from '../research-watch-owner-chat'
import { onResearchAttention } from './research-attention-signals'
import { createResearchAttentionStateStore } from './research-attention-state'
import {
  ResearchAttentionService,
  type ResearchAttentionRuntime
} from './research-attention-service'
import type { ResearchClaimsReading } from './research-inbox-records'

// The host's one attention service: desktop main for this computer's projects, orcad for a
// server's. Created on first use; from then on it keeps every signal the host's services raise.

/** The claim audit and scan read the paper; one reading per project serves this long. */
const CLAIMS_TTL_MS = 10 * 60_000
/** Push passes while a phone is subscribed; with the batch window a new item reaches it in ~2 min. */
const PUSH_PASS_MS = 45_000
/** A signal makes the next pass come sooner, once per burst of signals. */
const SIGNAL_PASS_DELAY_MS = 2_000

function cachedClaims(): (root: ResearchProjectRoot) => Promise<ResearchClaimsReading | null> {
  const cache = new Map<string, { at: number; reading: ResearchClaimsReading | null }>()
  return async (root) => {
    const hit = cache.get(root.path)
    if (hit && Date.now() - hit.at < CLAIMS_TTL_MS) {
      return hit.reading
    }
    const audit = await auditResearchHostClaims(root)
    // Why only with a claims ledger: without one every number in the paper reads as unbacked.
    const reading = audit.exists ? { audit, scan: await scanResearchHostClaims(root) } : null
    cache.set(root.path, { at: Date.now(), reading })
    return reading
  }
}

let shared: ResearchAttentionService | null = null

export function researchAttention(): ResearchAttentionService {
  if (!shared) {
    const service = new ResearchAttentionService({
      state: createResearchAttentionStateStore(),
      mirrors: researchMirrorStore(),
      watches: async () => (await readResearchRunWatches()).watches,
      desktopAttached: (runtime) =>
        process.versions.electron
          ? null
          : isDesktopBrowserBridgeHostEnabled() &&
            getDesktopBrowserBridgeRegistry(runtime).hasResearchAttachment(),
      claims: cachedClaims(),
      chatName: researchWatchOwnerChatName,
      now: () => new Date()
    })
    onResearchAttention((signal) => {
      void service
        .ingest(signal)
        .catch((error: unknown) => console.warn('[research-attention] signal not kept', error))
    })
    shared = service
  }
  return shared
}

/**
 * Starts the host's attention service with its runtime, so signals that name only a project are
 * placed, and returns it.
 */
export function startResearchAttention(
  runtime: ResearchAttentionRuntime
): ResearchAttentionService {
  const service = researchAttention()
  service.bindRuntime(runtime)
  return service
}

/**
 * Pushes what newly waits on the person while a phone wants pushes: a pass every 45 s, and soon
 * after any signal. Returns its stop.
 */
export function startResearchAttentionPushes(input: {
  service: ResearchAttentionService
  runtime: ResearchAttentionRuntime
  isWanted: () => boolean
  onNew: (items: readonly ResearchInboxItem[]) => void
  intervalMs?: number
}): () => void {
  let running = false
  let again = false
  let soon: ReturnType<typeof setTimeout> | null = null
  const pass = async (): Promise<void> => {
    if (running) {
      again = true
      return
    }
    if (!input.isWanted()) {
      return
    }
    running = true
    try {
      const fresh = await input.service.takeUnpushed(input.runtime)
      if (fresh.length) {
        input.onNew(fresh)
      }
    } catch (error) {
      console.warn('[research-attention] push pass failed', error)
    } finally {
      running = false
      if (again) {
        again = false
        void pass()
      }
    }
  }
  const timer = setInterval(() => void pass(), input.intervalMs ?? PUSH_PASS_MS)
  timer.unref?.()
  const unsubscribe = onResearchAttention(() => {
    soon ??= setTimeout(() => {
      soon = null
      void pass()
    }, SIGNAL_PASS_DELAY_MS)
    soon.unref?.()
  })
  void pass()
  return () => {
    clearInterval(timer)
    if (soon) {
      clearTimeout(soon)
    }
    unsubscribe()
  }
}

/** How often a server without its desktop looks for Runs whose results now wait for it. */
const PAUSED_RUN_PASS_MS = 2 * 60_000

/**
 * docs/ASTER-MAC-OFF.md D6, the notice half: once the desktop that carries a Run to another
 * server is gone, each chat watching that Run is told once that its results wait for the
 * desktop, so the agent moves on. Runs on a server's orcad only; returns its stop.
 */
export function startPausedRemoteRunNotes(input: {
  service: ResearchAttentionService
  runtime: ResearchAttentionRuntime
  note: (item: Extract<ResearchInboxItem, { kind: 'remote-run-paused' }>) => Promise<void>
  intervalMs?: number
}): () => void {
  let running = false
  const pass = async (): Promise<void> => {
    if (running) {
      return
    }
    running = true
    try {
      for (const item of await input.service.takeUntoldPausedRuns(input.runtime)) {
        await input.note(item)
      }
    } catch (error) {
      console.warn('[research-attention] paused Run notes failed', error)
    } finally {
      running = false
    }
  }
  const timer = setInterval(() => void pass(), input.intervalMs ?? PAUSED_RUN_PASS_MS)
  timer.unref?.()
  return () => clearInterval(timer)
}
