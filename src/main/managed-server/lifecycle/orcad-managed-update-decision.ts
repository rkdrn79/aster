/**
 * Whether a connect may put this app's orcad build on a host, shared by SSH and WSL: a host a
 * newer Orca activated is never downgraded, and a build the host rolled back from or that already
 * failed is not retried. The fenced activation applies it again, so a race cannot bypass it.
 */
import type { OrcadActivationRecord } from '../activation/orcad-activation-record'
import {
  refuseOrcadHostDowngrade,
  type OrcadHostVersionRefusal
} from '../../ssh/orcad-host-version-admission'
import { PRODUCT_NAME } from '../../../shared/product-brand'

export type ManagedOrcadAutoUpdateSkip =
  | 'current'
  /** Another build, but the host's active slot runs the same server code (equal fingerprints). */
  | 'same-code'
  | 'no-template'
  | 'rolled-back'
  | 'failed-before'
  | 'migrating'
  | OrcadHostVersionRefusal

/**
 * Why a host's orcad build may change, the same three for SSH and WSL. A connect applies every
 * skip. An explicit Update lifts only this host's own skips (rolled back, failed before), still
 * behind the terminal census, so it never downgrades a host a newer Orca runs. Force lifts every
 * skip and passes the census.
 */
export type OrcadUpdateIntent = 'connect' | 'update' | 'force'

export type ManagedOrcadAutoUpdatePlan =
  | { action: 'update' }
  | { action: 'skip'; reason: ManagedOrcadAutoUpdateSkip }

/**
 * The function fingerprints of the host's active slot and of this app's build for it. Null where a
 * slot carries none (built before 1.4.8), which never matches, so such a host updates as before.
 */
export type OrcadUpdateFingerprints = { active: string | null; candidate: string | null }

/** True only when both slots name the same server code. */
export function runsSameOrcadCode(fingerprints: OrcadUpdateFingerprints | undefined): boolean {
  return Boolean(fingerprints?.active && fingerprints.active === fingerprints.candidate)
}

export function planManagedOrcadAutoUpdate(input: {
  record: OrcadActivationRecord
  /** This app's bundled build for the host's target; null when the template lacks it. */
  candidateVersion: string | null
  appVersion: string
  /** An update to this app version already failed on this host. */
  failedBefore: boolean
  /** Absent when the caller did not compare them; the plan then decides on versions alone. */
  fingerprints?: OrcadUpdateFingerprints
}): ManagedOrcadAutoUpdatePlan {
  const { record, candidateVersion } = input
  if (!candidateVersion) {
    return { action: 'skip', reason: 'no-template' }
  }
  if (record.active === candidateVersion) {
    return { action: 'skip', reason: 'current' }
  }
  // Why before the other skips: nothing would change on the host, so there is nothing to retry,
  // refuse or wait for. A stopped host (active null) still starts.
  if (record.active !== null && runsSameOrcadCode(input.fingerprints)) {
    return { action: 'skip', reason: 'same-code' }
  }
  if (record.rolledBackFrom === candidateVersion) {
    return { action: 'skip', reason: 'rolled-back' }
  }
  const refusal = refuseOrcadHostDowngrade(record, candidateVersion, input.appVersion)
  if (refusal) {
    return { action: 'skip', reason: refusal }
  }
  // Why no `failedBefore` skip on a stopped host: nothing serves, so retrying is the only way back.
  if (record.active === null && record.previous !== null) {
    return { action: 'update' }
  }
  return input.failedBefore ? { action: 'skip', reason: 'failed-before' } : { action: 'update' }
}

export function planOrcadUpdateForIntent(
  intent: OrcadUpdateIntent,
  input: Parameters<typeof planManagedOrcadAutoUpdate>[0]
): ManagedOrcadAutoUpdatePlan {
  if (intent === 'force') {
    return { action: 'update' }
  }
  if (intent === 'connect') {
    return planManagedOrcadAutoUpdate(input)
  }
  // Why the fingerprints go too: a person asking for the update gets it, same code or not.
  const { rolledBackFrom: _retried, ...record } = input.record
  const { fingerprints: _same, ...asked } = input
  return planManagedOrcadAutoUpdate({ ...asked, record, failedBefore: false })
}

/** The fenced activation's admission for an intent: why it refuses the record, or null. */
export function admitOrcadRecordForIntent(
  intent: OrcadUpdateIntent,
  appVersion: string
): (record: OrcadActivationRecord, candidateVersion: string) => string | null {
  return (record, candidateVersion) =>
    orcadUpdateSkipRefusal(
      planOrcadUpdateForIntent(intent, {
        record,
        candidateVersion,
        appVersion,
        failedBefore: false
      }),
      record,
      candidateVersion,
      appVersion
    )
}

/** Why a fenced activation refuses a build the plan skips; null when it may activate. */
export function orcadUpdateSkipRefusal(
  plan: ManagedOrcadAutoUpdatePlan,
  record: OrcadActivationRecord,
  candidateVersion: string,
  appVersion: string
): string | null {
  if (plan.action !== 'skip' || plan.reason === 'current' || plan.reason === 'same-code') {
    return null
  }
  return plan.reason === 'rolled-back'
    ? `This host's server rolled back from ${candidateVersion}, so a connect does not activate ` +
        'it again; choose Update or Force to retry it.'
    : `${PRODUCT_NAME} ${record.activeAppVersion} last ran this host's server, newer than this ` +
        `${PRODUCT_NAME} (${appVersion}). Update ${PRODUCT_NAME} to start it.`
}
