import { translate } from '@/i18n/i18n'
import type { PairedHost, PairedHostConnection } from '@/web/web-paired-hosts'

/** One paired server as the Servers sheet and the header show it. */
export type PhoneHostRow = PairedHost & { connection: PairedHostConnection }

/** The state in the phone's words; a server nobody can reach reads "not connected", never an error. */
export function phoneHostConnectionLabel(connection: PairedHostConnection): string {
  switch (connection) {
    case 'connected':
      return translate('web.phoneHosts.connected', 'Connected')
    case 'connecting':
      return translate('web.phoneHosts.connecting', 'Connecting')
    case 'offline':
      return translate('web.phoneHosts.notConnected', 'Server not connected')
    case 'revoked':
      return translate('web.phoneHosts.revoked', 'This phone was removed from the server')
  }
}

/** How many servers other than the active one cannot be reached now, for the header's quiet note. */
export function phoneHostsNotConnectedCount(rows: readonly PhoneHostRow[]): number {
  return rows.filter(
    (row) => !row.active && (row.connection === 'offline' || row.connection === 'revoked')
  ).length
}

/** Active first, then the order the servers were paired. */
export function sortPhoneHostRows(rows: readonly PhoneHostRow[]): PhoneHostRow[] {
  return [...rows].sort((a, b) => Number(b.active) - Number(a.active))
}
