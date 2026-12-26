import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ORCAD_CLI_PACKAGE_FILENAME,
  ORCAD_SERVER_ENTRY_FILENAME,
  ORCAD_TEMPLATE_TARGETS_DIR,
  orcadArtifactFilenames,
  orcadTemplateCommonFilenames,
  orcadTemplateTargetFilenames
} from '../../src/shared/orcad-artifacts.ts'
import { computeOrcadFullVersion } from './orcad-artifact-version.mjs'
import {
  computeOrcadSlotFingerprint,
  normalizeOrcadCliPackage
} from './orcad-function-fingerprint.mjs'
import { templateTargetFingerprint } from './build-orcad-template.mjs'

const TARGET = 'linux-x64-glibc'
const directories = []
afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

function tempDir(prefix) {
  const directory = mkdtempSync(join(tmpdir(), prefix))
  directories.push(directory)
  return directory
}

function write(root, filename, content) {
  const path = join(root, ...filename.split('/'))
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

/** A slot the way build-orcad leaves it, stamped with a release's version and commit. */
function stampedSlot(stamp) {
  const dir = tempDir('orcad-fingerprint-')
  for (const filename of orcadArtifactFilenames(TARGET)) {
    write(dir, filename, `bytes of ${filename}`)
  }
  write(
    dir,
    ORCAD_CLI_PACKAGE_FILENAME,
    `${JSON.stringify({ type: 'commonjs', private: true, ...stamp })}\n`
  )
  return dir
}

function skillsTree() {
  const dir = tempDir('orcad-skills-')
  write(dir, 'aster-core/SKILL.md', '---\nname: aster-core\n---\nRecord runs.\n')
  write(dir, 'aster-core/agents/openai.yaml', 'policy: implicit\n')
  return dir
}

const RELEASE_A = { version: '1.4.8', commit: 'a'.repeat(40) }
const RELEASE_B = { version: '1.4.9', commit: 'b'.repeat(40) }

describe('the orcad function fingerprint', () => {
  it('stays the same across releases that only restamp version and commit', () => {
    const skillsDir = skillsTree()
    const first = stampedSlot(RELEASE_A)
    const second = stampedSlot(RELEASE_B)
    const options = { target: TARGET, skillsDir }
    expect(computeOrcadSlotFingerprint(first, options)).toBe(
      computeOrcadSlotFingerprint(second, options)
    )
    // The full version still moves, which is why it cannot decide on its own.
    expect(computeOrcadFullVersion(first, { target: TARGET })).not.toBe(
      computeOrcadFullVersion(second, { target: TARGET })
    )
  })

  it('changes when a bundle, the package shape or a skill changes', () => {
    const skillsDir = skillsTree()
    const slot = stampedSlot(RELEASE_A)
    const options = { target: TARGET, skillsDir }
    const before = computeOrcadSlotFingerprint(slot, options)
    write(slot, ORCAD_SERVER_ENTRY_FILENAME, 'changed server code')
    const afterCode = computeOrcadSlotFingerprint(slot, options)
    expect(afterCode).not.toBe(before)
    write(
      slot,
      ORCAD_CLI_PACKAGE_FILENAME,
      JSON.stringify({ type: 'module', private: true, ...RELEASE_A })
    )
    const afterPackage = computeOrcadSlotFingerprint(slot, options)
    expect(afterPackage).not.toBe(afterCode)
    write(skillsDir, 'aster-core/SKILL.md', '---\nname: aster-core\n---\nRecord runs and claims.\n')
    expect(computeOrcadSlotFingerprint(slot, options)).not.toBe(afterPackage)
  })

  it('keeps only what the CLI package does, in a fixed key order', () => {
    const stamped = Buffer.from(
      JSON.stringify({ commit: 'c'.repeat(40), version: '1.4.8', private: true, type: 'commonjs' })
    )
    expect(normalizeOrcadCliPackage(stamped).toString()).toBe('{"private":true,"type":"commonjs"}')
  })

  it("matches the template's per-target view of the same files", () => {
    const skillsDir = skillsTree()
    const slot = stampedSlot(RELEASE_A)
    const template = tempDir('orcad-template-')
    const files = {}
    for (const filename of orcadTemplateCommonFilenames()) {
      write(template, filename, `bytes of ${filename}`)
    }
    write(
      template,
      ORCAD_CLI_PACKAGE_FILENAME,
      `${JSON.stringify({ type: 'commonjs', private: true, ...RELEASE_B })}\n`
    )
    for (const filename of orcadTemplateTargetFilenames(TARGET)) {
      write(join(template, ORCAD_TEMPLATE_TARGETS_DIR, TARGET), filename, `bytes of ${filename}`)
      files[filename] = 'f'.repeat(64)
    }
    expect(templateTargetFingerprint(template, TARGET, { files }, skillsDir)).toBe(
      computeOrcadSlotFingerprint(slot, { target: TARGET, skillsDir })
    )
  })

  it('refuses a slot missing a shipped file', () => {
    const slot = stampedSlot(RELEASE_A)
    rmSync(join(slot, ORCAD_SERVER_ENTRY_FILENAME))
    expect(() => computeOrcadSlotFingerprint(slot, { target: TARGET })).toThrow(
      ORCAD_SERVER_ENTRY_FILENAME
    )
  })
})
