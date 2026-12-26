/** The managed server's update line in its details: whether this app's build would change it. */
import type { OrcadManagedUpdateState } from '../../../../shared/orcad-managed-runtime'
import { translate } from '@/i18n/i18n'

/** Null when the row already says it (held builds show as a deferral) or there is nothing to add. */
export function managedServerUpdateStateLabel(
  update: OrcadManagedUpdateState | undefined
): string | null {
  switch (update?.state) {
    case 'same-code':
      return translate(
        'auto.components.settings.managedServers.row.sameServerCode',
        'Same server code as this app, so it keeps running without an update.'
      )
    case 'available':
      return update.bundledVersion
        ? translate(
            'auto.components.settings.managedServers.row.updateAvailable',
            'Update available: {{version}}',
            { version: update.bundledVersion }
          )
        : translate(
            'auto.components.settings.managedServers.row.updateAvailableShort',
            'Update available'
          )
    case 'current':
    case 'held':
    case undefined:
      return null
  }
}
