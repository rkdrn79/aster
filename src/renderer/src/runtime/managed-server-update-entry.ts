/**
 * The paired-server update check reads a managed server's app version, and that label lags this
 * app's whenever the desktop skipped an update because the server code had not changed. The
 * desktop's own look decided the server is current, so the generic check must not call it out of
 * date ("Manual update") for a version gap that changes nothing.
 */
import type { ServerAutoUpdateHostStatus } from '../../../shared/server-auto-update'
import type { RemoteServerUpdateEntry } from './remote-server-update-coordinator'

export function reconcileManagedServerUpdateEntry(
  entry: RemoteServerUpdateEntry,
  status: ServerAutoUpdateHostStatus | undefined
): RemoteServerUpdateEntry {
  if (status?.updateAvailable !== false) {
    return entry
  }
  return entry.phase === 'manual' || entry.phase === 'available'
    ? { ...entry, phase: 'current', targetVersion: entry.currentVersion }
    : entry
}

/** The whole map, reconciled; the same map when nothing changed, so subscribers do not repaint. */
export function reconcileManagedServerUpdateEntries(
  entries: Map<string, RemoteServerUpdateEntry>,
  statuses: Record<string, ServerAutoUpdateHostStatus>
): Map<string, RemoteServerUpdateEntry> {
  let next: Map<string, RemoteServerUpdateEntry> | null = null
  for (const [environmentId, entry] of entries) {
    const reconciled = reconcileManagedServerUpdateEntry(entry, statuses[environmentId])
    if (reconciled !== entry) {
      next ??= new Map(entries)
      next.set(environmentId, reconciled)
    }
  }
  return next ?? entries
}
