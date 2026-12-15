import { useEffect } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-visibility-interval'
import { subscribePairedHostList } from '@/web/web-paired-hosts'
import { installPhoneInboxHostApi } from './phone-inbox-host-api'
import { pairedPhoneInboxHostApi } from './phone-inbox-paired-api'
import { refreshPhoneInbox } from './phone-inbox-store'

const POLL_MS = 30_000

/** Reads now and every 30 s while the page is visible; mount it once, in the shell. */
export function usePhoneInboxRefresh(): void {
  useEffect(() => {
    installPhoneInboxHostApi(pairedPhoneInboxHostApi)
    const stopPolling = installWindowVisibilityInterval({
      run: () => void refreshPhoneInbox(),
      // Why forced: coming back to the phone after a while is when a new decision is likeliest.
      runOnVisible: () => void refreshPhoneInbox({ force: true }),
      intervalMs: POLL_MS
    })
    // Why: a server just paired should list its items now, not at the next poll.
    const stopHostList = subscribePairedHostList(() => void refreshPhoneInbox({ force: true }))
    return () => {
      stopPolling()
      stopHostList()
    }
  }, [])
}
