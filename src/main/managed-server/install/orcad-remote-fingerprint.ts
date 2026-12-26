/**
 * The function fingerprint of a version installed on a host, read from its slot. Hosts a desktop
 * before 1.4.8 deployed have none: they answer null and update the way they always have, once.
 */
import { ORCAD_FINGERPRINT_FILENAME } from '../../../shared/orcad-artifacts'
import { joinRemotePath } from '../../ssh/ssh-remote-platform'
import { parseOrcadFunctionFingerprint } from '../../orcad/orcad-slot-fingerprint'
import type { OrcadRemoteExecTarget } from './orcad-remote-runtime-control'
import { readBoundedOrcadRemoteRecord } from './orcad-remote-record-file'
import { ORCAD_INSTALL_MODEL } from './remote-install-model'
import { computeRemoteInstallDir } from './remote-versioned-install'

const FINGERPRINT_MAX_BYTES = 256

/**
 * Why a cache by version: an installed version's directory never changes, and the version hashes
 * every byte the fingerprint is taken over, so a host on the same code is not read again on each
 * connect. Only found fingerprints are kept: a host without one is about to update anyway.
 */
const fingerprintsByVersion = new Map<string, string>()

/** Null when the slot has no fingerprint or it cannot be read: the caller then updates as before. */
export async function readRemoteOrcadFunctionFingerprint(
  target: OrcadRemoteExecTarget & { remoteHome: string },
  version: string
): Promise<string | null> {
  const known = fingerprintsByVersion.get(version)
  if (known) {
    return known
  }
  const found = await readSlotFingerprint(target, version)
  if (found) {
    fingerprintsByVersion.set(version, found)
  }
  return found
}

export function resetRemoteOrcadFingerprintsForTests(): void {
  fingerprintsByVersion.clear()
}

async function readSlotFingerprint(
  target: OrcadRemoteExecTarget & { remoteHome: string },
  version: string
): Promise<string | null> {
  const slotDir = computeRemoteInstallDir(
    ORCAD_INSTALL_MODEL,
    target.remoteHome,
    version,
    target.host.pathFlavor
  )
  try {
    const read = await readBoundedOrcadRemoteRecord(
      target,
      joinRemotePath(target.host, slotDir, ORCAD_FINGERPRINT_FILENAME),
      FINGERPRINT_MAX_BYTES
    )
    return read.state === 'present' ? parseOrcadFunctionFingerprint(read.raw) : null
  } catch {
    // Why not fail the check: an unreadable fingerprint only costs the restart it always cost.
    return null
  }
}
