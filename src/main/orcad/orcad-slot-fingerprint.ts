/**
 * A slot's function fingerprint on disk: written into the local slot from the template manifest,
 * uploaded with the slot, and read back from the host's active slot to decide whether an update
 * would change anything but the release stamps.
 */
import { readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ORCAD_FINGERPRINT_FILENAME } from '../../shared/orcad-artifacts'

const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/

/** The fingerprint in a `.fingerprint` file's text, or null when it holds anything else. */
export function parseOrcadFunctionFingerprint(raw: string | null | undefined): string | null {
  const value = raw?.trim() ?? ''
  return FINGERPRINT_PATTERN.test(value) ? value : null
}

/** Puts the template's fingerprint in a slot; a template without one leaves the slot without. */
export async function writeOrcadSlotFingerprint(
  slotDir: string,
  fingerprint: string | undefined
): Promise<void> {
  const value = parseOrcadFunctionFingerprint(fingerprint)
  if (!value) {
    return
  }
  const path = join(slotDir, ORCAD_FINGERPRINT_FILENAME)
  const current = await readFile(path, 'utf8').catch(() => null)
  if (parseOrcadFunctionFingerprint(current) !== value) {
    await writeFile(path, `${value}\n`, { mode: 0o600 })
  }
}

/** This desktop's fingerprint for a materialized slot; null for a slot built without one. */
export function readLocalOrcadFunctionFingerprint(slotDir: string): string | null {
  try {
    return parseOrcadFunctionFingerprint(
      readFileSync(join(slotDir, ORCAD_FINGERPRINT_FILENAME), 'utf8')
    )
  } catch {
    return null
  }
}
