import { sha256OfFile } from './research-file-transactions.mjs'

// What a verification rests on, taken from a Run's own records: the code it recorded, its config
// file and its exit. A claim keeps this beside the value it checked (`evidence[].runRecord`); when
// the Run's records later differ, what was verified is no longer what is there, and the Run and
// the claim read `stale` (evidence stages, plan 4.6-1).

const RECORD_KEYS = ['commit', 'dirty', 'patchSha256', 'configSha256', 'state', 'exitCode']

/** `manifest` is the Run's parsed run.json (or null); `paths` its runPaths(). */
export async function runRecordSnapshot(paths, manifest) {
  return {
    commit: manifest?.code?.commit ?? null,
    dirty: manifest?.code?.dirty ?? null,
    patchSha256: manifest?.code?.patchSha256 ?? null,
    configSha256: await sha256OfFile(paths.config).catch(() => null),
    state: manifest?.execution?.state ?? null,
    exitCode: manifest?.execution?.exitCode ?? null
  }
}

/**
 * The record fields that differ. Only fields the older snapshot has are compared, so a claim
 * recorded before a field existed is not called stale for it.
 */
export function runRecordChanges(recorded, current) {
  if (!recorded || typeof recorded !== 'object') {
    return []
  }
  return RECORD_KEYS.filter(
    (key) => key in recorded && (recorded[key] ?? null) !== (current?.[key] ?? null)
  )
}
