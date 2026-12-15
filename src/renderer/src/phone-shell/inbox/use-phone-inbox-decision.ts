import { useCallback, useRef, useState } from 'react'
import { sendPhoneInboxAction, type PhoneInboxAction } from './phone-inbox-decide'
import { getPhoneInboxHostApi, type PhoneInboxHostApi } from './phone-inbox-host-api'
import type { PhoneInboxEntry } from './phone-inbox-model'
import { refreshPhoneInbox } from './phone-inbox-store'

/** Where a decision stands. A sheet shows exactly one of these. */
export type PhoneInboxPhase =
  | { name: 'idle' }
  | { name: 'busy'; action: PhoneInboxAction['type'] }
  /** The record changed after the phone listed it; nothing was recorded. "Reload" re-reads. */
  | { name: 'stale' }
  /** Decided. `receipt` is the one line the sheet leaves behind; null when there is none to say. */
  | { name: 'done'; receipt: string | null; result: unknown }
  /** The server was not connected; nothing was recorded, and the same answer can be sent again. */
  | { name: 'unreachable' }
  | { name: 'old-server' }
  | { name: 'refused'; message: string }

export type PhoneInboxDecision = {
  phase: PhoneInboxPhase
  /**
   * Sends one answer to the item's server. `receipt` is the line shown once it is recorded;
   * resolves to whether it was recorded. A stale record, an unreachable server and a refusal
   * move `phase` and send nothing twice.
   */
  send: (
    action: PhoneInboxAction,
    receipt?: string | ((result: unknown) => string | null)
  ) => Promise<boolean>
  /** After "This changed since you opened it": re-reads the inbox, then clears the stale state. */
  reload: () => Promise<void>
  /** Back to idle, e.g. after reading a failure. */
  reset: () => void
}

/**
 * The decision state of one open sheet. The api defaults to the installed paired servers; tests
 * and the e2e pass a fake. The record is re-listed after every outcome that may have changed it,
 * so the list behind the sheet is never older than the answer.
 */
export function usePhoneInboxDecision(
  entry: PhoneInboxEntry,
  api?: PhoneInboxHostApi
): PhoneInboxDecision {
  const [phase, setPhase] = useState<PhoneInboxPhase>({ name: 'idle' })
  // Why a ref: a double tap must not send twice before the first render shows "busy".
  const busy = useRef(false)

  const send = useCallback<PhoneInboxDecision['send']>(
    async (action, receipt) => {
      if (busy.current) {
        return false
      }
      busy.current = true
      setPhase({ name: 'busy', action: action.type })
      try {
        const host = api ?? getPhoneInboxHostApi()
        const outcome = await sendPhoneInboxAction(host, entry, action)
        switch (outcome.status) {
          case 'done': {
            const text = typeof receipt === 'function' ? receipt(outcome.result) : (receipt ?? null)
            setPhase({ name: 'done', receipt: text, result: outcome.result })
            void refreshPhoneInbox({ force: true, api: host })
            return true
          }
          case 'stale':
            setPhase({ name: 'stale' })
            return false
          case 'unreachable':
            setPhase({ name: 'unreachable' })
            return false
          case 'old-server':
            setPhase({ name: 'old-server' })
            return false
          case 'refused':
            setPhase({ name: 'refused', message: outcome.message })
            return false
        }
      } finally {
        busy.current = false
      }
    },
    [api, entry]
  )

  const reload = useCallback(async () => {
    await refreshPhoneInbox({ force: true, api: api ?? getPhoneInboxHostApi() })
    setPhase({ name: 'idle' })
  }, [api])

  const reset = useCallback(() => setPhase({ name: 'idle' }), [])

  return { phase, send, reload, reset }
}
