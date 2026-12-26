import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ORCAD_FINGERPRINT_FILENAME } from '../../shared/orcad-artifacts'
import {
  parseOrcadFunctionFingerprint,
  readLocalOrcadFunctionFingerprint,
  writeOrcadSlotFingerprint
} from './orcad-slot-fingerprint'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function slot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'orcad-slot-fingerprint-'))
  dirs.push(dir)
  return dir
}

describe('a slot fingerprint file', () => {
  const fingerprint = 'd'.repeat(64)

  it('round-trips through the slot', async () => {
    const dir = slot()
    expect(readLocalOrcadFunctionFingerprint(dir)).toBeNull()
    await writeOrcadSlotFingerprint(dir, fingerprint)
    expect(readFileSync(join(dir, ORCAD_FINGERPRINT_FILENAME), 'utf8')).toBe(`${fingerprint}\n`)
    expect(readLocalOrcadFunctionFingerprint(dir)).toBe(fingerprint)
  })

  it('reads anything but a digest as no fingerprint, so the host updates as before', () => {
    expect(parseOrcadFunctionFingerprint(` ${fingerprint}\n`)).toBe(fingerprint)
    expect(parseOrcadFunctionFingerprint('0.1.0+abc')).toBeNull()
    expect(parseOrcadFunctionFingerprint('')).toBeNull()
    expect(parseOrcadFunctionFingerprint(null)).toBeNull()
    const dir = slot()
    writeFileSync(join(dir, ORCAD_FINGERPRINT_FILENAME), 'not a digest')
    expect(readLocalOrcadFunctionFingerprint(dir)).toBeNull()
  })

  it('writes nothing for a template that has none', async () => {
    const dir = slot()
    await writeOrcadSlotFingerprint(dir, undefined)
    expect(readLocalOrcadFunctionFingerprint(dir)).toBeNull()
  })
})
