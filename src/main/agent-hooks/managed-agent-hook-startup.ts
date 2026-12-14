import { deliverLocalAsterSkills } from '../skills/aster-skill-delivery-local'
import { recordManagedHookInstallFailure } from './install-telemetry'
import {
  installManagedAgentHooks,
  resolveStartupManagedHookAction,
  shouldContinueManagedHookStartup
} from './managed-agent-hook-controls'

type StartupHookSettings = NonNullable<Parameters<typeof installManagedAgentHooks>[0]>

/** Installs or refreshes this host's managed agent hooks once at process start; never removes. */
export function reconcileStartupManagedAgentHooks(host: {
  getSettings: () => StartupHookSettings
  isQuitting: () => boolean
  shouldHydrateShellPath: boolean
}): void {
  // Why before the hook switch: skills are not status hooks, and every start (an orcad start is
  // also every auto-update) must bring the host's skill folders up to this version.
  void deliverLocalAsterSkills(host.getSettings())
  // Why skip rather than remove when the off switch is set: the hook files are user-global but this
  // decision reads only THIS profile's settings, so removing here deletes the hooks every other Orca
  // instance depends on (STA-5679). Skipping already keeps removed hooks from reappearing on launch.
  if (resolveStartupManagedHookAction(host.getSettings()) !== 'install') {
    return
  }
  void installManagedAgentHooks(host.getSettings(), {
    shouldHydrateShellPath: host.shouldHydrateShellPath,
    onInstallError: recordManagedHookInstallFailure,
    shouldContinue: (agent) =>
      shouldContinueManagedHookStartup(host.isQuitting(), host.getSettings(), agent)
  }).catch((error: unknown) =>
    console.warn('[agent-hooks] failed to reconcile managed hooks on startup:', error)
  )
}
