import { useEffect, useState } from 'react'
import {
  connectPairedHost,
  listPairedHosts,
  readPairedHostConnection,
  subscribePairedHostConnections,
  subscribePairedHostList
} from '@/web/web-paired-hosts'
import { usePhoneHostStatus, type PhoneHostConnection } from '../use-phone-host-status'
import { sortPhoneHostRows, type PhoneHostRow } from './phone-hosts-model'

function readRows(activeConnection: PhoneHostConnection): PhoneHostRow[] {
  return sortPhoneHostRows(
    listPairedHosts().map((host) => ({
      ...host,
      // Why the app's own status for the active server: its connection is the one the shell watches.
      connection: host.active
        ? activeConnection === 'connected'
          ? 'connected'
          : activeConnection === 'offline'
            ? 'offline'
            : 'connecting'
        : readPairedHostConnection(host.id)
    }))
  )
}

/**
 * Every paired server with its link state. The other servers' sockets are opened here, once, so
 * "not connected" is known before anything is asked of them; it follows each socket as it changes.
 */
export function usePhonePairedHosts(): PhoneHostRow[] {
  const active = usePhoneHostStatus()
  const [rows, setRows] = useState<PhoneHostRow[]>(() => readRows(active.connection))
  useEffect(() => {
    const update = (): void => setRows(readRows(active.connection))
    for (const host of listPairedHosts()) {
      if (!host.active) {
        connectPairedHost(host.id)
      }
    }
    update()
    const stopList = subscribePairedHostList(() => {
      for (const host of listPairedHosts()) {
        if (!host.active) {
          connectPairedHost(host.id)
        }
      }
      update()
    })
    const stopConnections = subscribePairedHostConnections(update)
    return () => {
      stopList()
      stopConnections()
    }
  }, [active.connection])
  return rows
}
