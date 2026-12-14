import { deliverLocalAsterSkills } from '../skills/aster-skill-delivery-local'
import { recordManagedHookInstallFailure } from './install-telemetry'
import {
  installManagedAgentHooks,
  resolveStartupManagedHookAction,
  shouldContinueManagedHookStartup
} from './managed-agent-hook-controls'

type StartupHookSettings = NonNullable<Parameters<typeof installManagedAgentHooks>[0]>
type StartupHookHost = {
  getSettings: () => StartupHookSettings
  isQuitting: () => boolean
  shouldHydrateShellPath: boolean
}

// Why later passes: Claude's hook runtime is only written for a Claude whose version is known, and a
// start-time `--version` can miss on a loaded host (a network home, a first run under a security
// scan). Nothing else re-installs the default home's hooks, so the runtime would wait for the next
// start; these passes ask again with a longer allowance.
const LATE_CLAUDE_VERSION_DELAYS_MS: readonly number[] = [20_000, 90_000, 300_000]
const LATE_CLAUDE_VERSION_PROBE_TIMEOUT_MS = 20_000

function installRuntimeOnceClaudeVersionResolves(host: StartupHookHost, pass = 0): void {
  const delay = LATE_CLAUDE_VERSION_DELAYS_MS[pass]
  if (delay === undefined) {
    return
  }
  const timer = setTimeout(() => {
    if (!shouldContinueManagedHookStartup(host.isQuitting(), host.getSettings(), 'claude')) {
      return
    }
    let unresolved = false
    void installManagedAgentHooks(host.getSettings(), {
      shouldHydrateShellPath: host.shouldHydrateShellPath,
      agents: ['claude'],
      claudeVersionProbeTimeoutMs: LATE_CLAUDE_VERSION_PROBE_TIMEOUT_MS,
      onInstallError: recordManagedHookInstallFailure,
      shouldContinue: (agent) =>
        shouldContinueManagedHookStartup(host.isQuitting(), host.getSettings(), agent),
      onClaudeVersionUnresolved: () => {
        unresolved = true
      }
    })
      .then(() => {
        if (unresolved) {
          installRuntimeOnceClaudeVersionResolves(host, pass + 1)
        }
      })
      .catch((error: unknown) =>
        console.warn('[agent-hooks] late Claude hook install failed:', error)
      )
  }, delay)
  timer.unref()
}

/** Installs or refreshes this host's managed agent hooks once at process start; never removes. */
export function reconcileStartupManagedAgentHooks(host: StartupHookHost): void {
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
      shouldContinueManagedHookStartup(host.isQuitting(), host.getSettings(), agent),
    onClaudeVersionUnresolved: () => installRuntimeOnceClaudeVersionResolves(host)
  }).catch((error: unknown) =>
    console.warn('[agent-hooks] failed to reconcile managed hooks on startup:', error)
  )
}
