/** The up-to-date line for a host that runs another build than this app's with the same code. */
import { translate } from '@/i18n/i18n'

/**
 * Why its own line: the version shown is the host's, not this app's, and without the reason that
 * reads as an update the desktop forgot. The desktop compared what the server runs and found
 * nothing to change, so the host keeps its build and is not restarted.
 */
export function sameServerCodeLine(version: string | null): string {
  return version
    ? translate(
        'auto.components.settings.serverAutoUpdate.upToDateSameCode',
        'Up to date · same server code · {{version}}',
        { version }
      )
    : translate(
        'auto.components.settings.serverAutoUpdate.upToDateSameCodeShort',
        'Up to date · same server code'
      )
}
