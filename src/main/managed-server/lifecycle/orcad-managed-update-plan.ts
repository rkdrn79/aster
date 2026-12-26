/**
 * What a connect would do on a host, read without the lifecycle lock or any change on the host:
 * this app's build for the host's target and, when the versions differ, whether the host's active
 * slot runs the same server code. Kept apart from the update itself so a status read stays light.
 */
import {
  planOrcadUpdateForIntent,
  type ManagedOrcadAutoUpdatePlan,
  type OrcadUpdateFingerprints
} from './orcad-managed-update-decision'
import { materializeOrcadArtifact } from '../../orcad/orcad-artifact-materializer'
import {
  OrcadArtifactsUnavailableError,
  OrcadHostUnsupportedError
} from '../../orcad/orcad-host-unavailable'
import { readLocalOrcadFunctionFingerprint } from '../../orcad/orcad-slot-fingerprint'
import type { OrcadRemoteContext } from '../install/orcad-remote-context'
import { readRemoteOrcadFunctionFingerprint } from '../install/orcad-remote-fingerprint'
import { readLocalFullVersion } from '../install/remote-versioned-install'

/** What a connect would do on a host whose context is already read, without changing it. */
export async function planManagedOrcadUpdateFor(
  context: OrcadRemoteContext,
  args: { appVersion: string; failedBefore: boolean }
): Promise<{
  activeVersion: string | null
  candidateVersion: string | null
  plan: ManagedOrcadAutoUpdatePlan
}> {
  const bundled = await bundledOrcadBuild(context.serverTarget)
  const candidateVersion = bundled?.version ?? null
  return {
    activeVersion: context.activationRecord.active,
    candidateVersion,
    plan: planOrcadUpdateForIntent('connect', {
      record: context.activationRecord,
      candidateVersion,
      appVersion: args.appVersion,
      failedBefore: args.failedBefore,
      fingerprints: await updateFingerprints(context, bundled)
    })
  }
}

type OrcadTarget = Parameters<typeof materializeOrcadArtifact>[0]
export type BundledOrcadBuild = { version: string; fingerprint: string | null }

/**
 * Read off the host only when the versions differ and this build has a fingerprint to compare:
 * an equal version is current anyway, and a build without one cannot match.
 */
export async function updateFingerprints(
  context: OrcadRemoteContext,
  bundled: BundledOrcadBuild | null
): Promise<OrcadUpdateFingerprints | undefined> {
  const active = context.activationRecord.active
  if (!bundled?.fingerprint || !active || active === bundled.version) {
    return undefined
  }
  return {
    candidate: bundled.fingerprint,
    active: await readRemoteOrcadFunctionFingerprint(
      { conn: context.connection, host: context.host, remoteHome: context.remoteHome },
      active
    )
  }
}

// Why per session: the packaged template can't change while the app runs, and hashing it costs a read.
const bundledBuilds = new Map<OrcadTarget, Promise<BundledOrcadBuild | null>>()

export function bundledOrcadBuild(target: OrcadTarget): Promise<BundledOrcadBuild | null> {
  let build = bundledBuilds.get(target)
  if (!build) {
    build = materializeOrcadArtifact(target).then(
      (slotDir) => ({
        version: readLocalFullVersion(slotDir),
        fingerprint: readLocalOrcadFunctionFingerprint(slotDir)
      }),
      (error: unknown) => {
        if (
          error instanceof OrcadHostUnsupportedError ||
          error instanceof OrcadArtifactsUnavailableError
        ) {
          return null
        }
        throw error
      }
    )
    // A transient local failure must not stick for the session.
    build.catch(() => bundledBuilds.delete(target))
    bundledBuilds.set(target, build)
  }
  return build
}

export function resetBundledOrcadBuildsForTests(): void {
  bundledBuilds.clear()
}
