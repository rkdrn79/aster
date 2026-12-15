import { useEffect, useState } from 'react'
import {
  getPhoneInboxHostApi,
  isHostUnreachableError,
  isMethodMissingError
} from './phone-inbox-host-api'
import type { PhoneInboxHostApi } from './phone-inbox-host-api'
import type { PhoneInboxEntry } from './phone-inbox-model'

/** The record behind an item, read from its server for the sheet. */
export type PhoneInboxRecord<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  /** The server answered but the record is not there any more. */
  | { status: 'missing' }
  | { status: 'unreachable' }
  | { status: 'old-server' }
  | { status: 'error'; message: string }

/**
 * Loads what the sheet shows about an item. It reads again whenever the item's hash changes, which
 * is what "Reload" after a stale decision relies on. `load` returns null for a record that is gone.
 */
export function usePhoneInboxRecord<T>(
  entry: PhoneInboxEntry,
  load: (api: PhoneInboxHostApi, entry: PhoneInboxEntry) => Promise<T | null>,
  api?: PhoneInboxHostApi
): PhoneInboxRecord<T> {
  const [record, setRecord] = useState<PhoneInboxRecord<T>>({ status: 'loading' })
  const { hostId, item } = entry
  // Why not `entry`/`load` in the deps: both are new objects each render; the hash is the record.
  useEffect(() => {
    let active = true
    setRecord({ status: 'loading' })
    void (async () => {
      try {
        const data = await load(api ?? getPhoneInboxHostApi(), entry)
        if (active) {
          setRecord(data === null ? { status: 'missing' } : { status: 'ready', data })
        }
      } catch (cause) {
        if (!active) {
          return
        }
        setRecord(
          isHostUnreachableError(cause)
            ? { status: 'unreachable' }
            : isMethodMissingError(cause)
              ? { status: 'old-server' }
              : { status: 'error', message: cause instanceof Error ? cause.message : String(cause) }
        )
      }
    })()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostId, item.id, item.contentHash, api])
  return record
}
