import type {
  OrcadManagedRuntimeStatus,
  OrcadManagedUpdateState
} from '../../shared/orcad-managed-runtime'
import { CLI_NAME } from '../../shared/product-brand'

function count(value: number | null): string {
  return value === null ? 'unverifiable' : String(value)
}

/** Why the same-code line names this app's build: the active version differs from it on purpose. */
export function formatManagedServerUpdateLine(update: OrcadManagedUpdateState): string {
  const bundled = update.bundledVersion ?? 'this build'
  switch (update.state) {
    case 'current':
      return 'Update: up to date'
    case 'same-code':
      return `Update: up to date (same server code as ${bundled}; no restart needed)`
    case 'available':
      return `Update: available (${bundled}); run \`${CLI_NAME} environment update\``
    case 'held':
      return `Update: ${bundled} held back${update.reason ? `: ${update.reason}` : ''}`
  }
}

export function formatManagedServerStatus(status: OrcadManagedRuntimeStatus): string {
  const lines = [
    `Active version: ${status.activeVersion ?? 'none'}`,
    `Previous version: ${status.previousVersion ?? 'none'}${status.rollbackAvailable ? ' (rollback available)' : ''}`,
    `Live terminals: ${count(status.terminals.liveSessions)}`
  ]
  if (status.update) {
    lines.push(formatManagedServerUpdateLine(status.update))
  }
  if (status.recovery) {
    lines.push(
      `Interrupted ${status.recovery.operation} of ${status.recovery.version} (${status.recovery.phase}); run \`${CLI_NAME} environment recover\`.`
    )
  }
  if (status.migration) {
    lines.push(`Migration into this server: ${status.migration.phase}`)
  }
  if (status.deferredUpdate) {
    lines.push(
      `Deferred update to ${status.deferredUpdate.candidateVersion}: ${status.deferredUpdate.reason}`
    )
  }
  return lines.join('\n')
}
