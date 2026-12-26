/**
 * The update line `environment status` and Settings show for a managed server: whether this app's
 * build would change it, read the way a connect decides, so the two never disagree.
 */
import { getAppEnvironment } from '../../../shared/app-environment'
import type { OrcadManagedUpdateState } from '../../../shared/orcad-managed-runtime'
import type { OrcadRemoteContext } from '../install/orcad-remote-context'
import { planManagedOrcadUpdateFor } from './orcad-managed-update-plan'
import type { ManagedOrcadAutoUpdatePlan } from './orcad-managed-update-decision'
import { orcadUpdateFailedThisLaunch } from './orcad-managed-update-failure-memory'

/** Null when this app carries no server build for the host: there is nothing to compare. */
export function managedOrcadUpdateState(
  plan: ManagedOrcadAutoUpdatePlan,
  bundledVersion: string | null
): OrcadManagedUpdateState | null {
  if (plan.action === 'update') {
    return { state: 'available', bundledVersion }
  }
  switch (plan.reason) {
    case 'no-template':
      return null
    case 'current':
      return { state: 'current', bundledVersion }
    case 'same-code':
      return { state: 'same-code', bundledVersion }
    case 'rolled-back':
      return { state: 'held', bundledVersion, reason: 'this server was rolled back from it' }
    case 'failed-before':
      return { state: 'held', bundledVersion, reason: 'the last update to it failed' }
    case 'migrating':
      return { state: 'held', bundledVersion, reason: 'a move into this server is still running' }
    case 'host-newer':
      return { state: 'held', bundledVersion, reason: 'a newer app last ran this server' }
  }
}

/** Undefined when the comparison itself failed: the status still answers without it. */
export async function readManagedOrcadUpdateState(
  context: OrcadRemoteContext
): Promise<OrcadManagedUpdateState | undefined> {
  try {
    const read = await planManagedOrcadUpdateFor(context, {
      appVersion: getAppEnvironment().getVersion(),
      failedBefore: orcadUpdateFailedThisLaunch({ kind: 'ssh', id: context.target.id })
    })
    return managedOrcadUpdateState(read.plan, read.candidateVersion) ?? undefined
  } catch {
    return undefined
  }
}
