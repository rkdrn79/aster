import { useMemo } from 'react'
import { create } from 'zustand'
import {
  parseResearchInboxList,
  RESEARCH_INBOX_METHODS,
  type ResearchInboxItem
} from '../../../../shared/research/research-inbox'
import {
  getPhoneInboxHostApi,
  isHostUnreachableError,
  isMethodMissingError,
  type PhoneInboxHostApi
} from './phone-inbox-host-api'
import type { PhoneInboxEntry } from './phone-inbox-model'

const STALE_AFTER_MS = 8_000
const LIST_TIMEOUT_MS = 8_000

/** What one server last told the phone is waiting on the person. */
export type PhoneInboxHostRead =
  | { status: 'loading' }
  | {
      status: 'ready'
      items: ResearchInboxItem[]
      /** Workspaces the server could not read, so a gap never reads as "nothing waiting". */
      unreadable: { worktreeId: string; reason: string }[]
      /** Items of kinds this build does not know yet (a newer server). */
      skipped: number
      readAt: number
    }
  /** Not connected now. `last` is what it said before, kept so a tapped push still finds its item;
   *  `lastReadyAt` is when it last answered, null for a server never reached in this session. */
  | { status: 'offline'; since: number; lastReadyAt: number | null; last: ResearchInboxItem[] }
  /** The server predates `researchInbox.list`; Home's proposal and plan rows cover it. */
  | { status: 'update-needed' }
  | { status: 'error'; message: string; last: ResearchInboxItem[] }

type PhoneInboxState = {
  reads: Readonly<Record<string, PhoneInboxHostRead>>
  /** Server names as of the last refresh, so a forgotten server's rows leave the list. */
  hostNames: Readonly<Record<string, string>>
}

export const usePhoneInbox = create<PhoneInboxState>(() => ({ reads: {}, hostNames: {} }))

const inFlight = new Map<string, Promise<void>>()

function lastItems(read: PhoneInboxHostRead | undefined): ResearchInboxItem[] {
  return read?.status === 'ready' || read?.status === 'offline' || read?.status === 'error'
    ? read.status === 'ready'
      ? read.items
      : read.last
    : []
}

function lastReadyAt(read: PhoneInboxHostRead | undefined): number | null {
  return read?.status === 'ready'
    ? read.readAt
    : read?.status === 'offline'
      ? read.lastReadyAt
      : null
}

function setRead(hostId: string, read: PhoneInboxHostRead): void {
  usePhoneInbox.setState((state) => ({ reads: { ...state.reads, [hostId]: read } }))
}

async function readHost(api: PhoneInboxHostApi, hostId: string): Promise<void> {
  const previous = usePhoneInbox.getState().reads[hostId]
  try {
    // Why short: a server that is down must read "not connected" in seconds, not after the
    // connection's own 30 s wait; the next poll tries again.
    const answer = await api.call<unknown>(
      hostId,
      RESEARCH_INBOX_METHODS.list,
      {},
      {
        timeoutMs: LIST_TIMEOUT_MS
      }
    )
    const list = parseResearchInboxList(answer)
    setRead(hostId, {
      status: 'ready',
      items: list.items,
      unreadable: list.unreadable,
      skipped: list.skipped,
      readAt: Date.now()
    })
  } catch (cause) {
    if (isMethodMissingError(cause)) {
      setRead(hostId, { status: 'update-needed' })
    } else if (isHostUnreachableError(cause)) {
      setRead(hostId, {
        status: 'offline',
        since: previous?.status === 'offline' ? previous.since : Date.now(),
        lastReadyAt: lastReadyAt(previous),
        last: lastItems(previous)
      })
    } else {
      setRead(hostId, {
        status: 'error',
        message: cause instanceof Error ? cause.message : String(cause),
        last: lastItems(previous)
      })
    }
  }
}

/**
 * Reads every paired server's inbox, each on its own: one server that is down never holds up the
 * others. A server read in the last few seconds is not asked again unless `force`.
 */
export function refreshPhoneInbox(
  options: { force?: boolean; api?: PhoneInboxHostApi } = {}
): Promise<void> {
  const api = options.api ?? getPhoneInboxHostApi()
  const hosts = api.hosts()
  const names = Object.fromEntries(hosts.map((host) => [host.id, host.name]))
  usePhoneInbox.setState((state) => ({
    hostNames: names,
    // Why: a server the phone forgot must stop listing its items.
    reads: Object.fromEntries(Object.entries(state.reads).filter(([id]) => id in names))
  }))
  return Promise.all(
    hosts.map((host) => {
      const current = usePhoneInbox.getState().reads[host.id]
      const fresh = current?.status === 'ready' && Date.now() - current.readAt < STALE_AFTER_MS
      if (!options.force && (fresh || current?.status === 'update-needed')) {
        return Promise.resolve()
      }
      const pending = inFlight.get(host.id)
      if (pending) {
        return pending
      }
      if (!current) {
        setRead(host.id, { status: 'loading' })
      }
      const read = readHost(api, host.id).finally(() => inFlight.delete(host.id))
      inFlight.set(host.id, read)
      return read
    })
  ).then(() => undefined)
}

/** Every item of every server that answered, as entries; offline servers list nothing. */
export function selectPhoneInboxEntries(state: PhoneInboxState): PhoneInboxEntry[] {
  return Object.entries(state.reads).flatMap(([hostId, read]) =>
    read.status === 'ready'
      ? read.items.map((item) => ({ hostId, hostName: state.hostNames[hostId] ?? hostId, item }))
      : []
  )
}

/** Items a tapped push may name, including those of a server that has just gone quiet. */
export function selectPhoneInboxEntriesForOpen(state: PhoneInboxState): PhoneInboxEntry[] {
  return Object.entries(state.reads).flatMap(([hostId, read]) =>
    read.status === 'ready' || read.status === 'offline' || read.status === 'error'
      ? lastItems(read).map((item) => ({
          hostId,
          hostName: state.hostNames[hostId] ?? hostId,
          item
        }))
      : []
  )
}

/** The inbox's entries, recomputed only when a read changes (a selector returning a new array each time would loop). */
export function usePhoneInboxEntries(): PhoneInboxEntry[] {
  const reads = usePhoneInbox((state) => state.reads)
  const hostNames = usePhoneInbox((state) => state.hostNames)
  return useMemo(() => selectPhoneInboxEntries({ reads, hostNames }), [reads, hostNames])
}

export function findPhoneInboxEntry(
  state: PhoneInboxState,
  hostId: string,
  itemId: string
): PhoneInboxEntry | null {
  return (
    selectPhoneInboxEntriesForOpen(state).find(
      (entry) => entry.hostId === hostId && entry.item.id === itemId
    ) ?? null
  )
}
