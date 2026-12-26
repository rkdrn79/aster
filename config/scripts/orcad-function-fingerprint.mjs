import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import {
  ORCAD_CLI_PACKAGE_FILENAME,
  orcadArtifactFilenames
} from '../../src/shared/orcad-artifacts.ts'

/**
 * What a server slot does, apart from what it is called. The full version (`0.1.0+<hash>`) hashes
 * every byte, so the release stamps in the CLI package (`version`, `commit`) give every desktop
 * release a new server version even when no server code moved. This hash leaves those stamps out,
 * so a desktop can tell "same server, new label" from a real update and skip the restart.
 *
 * Why a scheme tag: changing what counts as metadata must not let an old fingerprint match a new
 * one by accident; a new tag makes every host update once instead.
 */
export const ORCAD_FUNCTION_FINGERPRINT_SCHEME = 'aster-orcad-function-fingerprint/v1'

/** Release stamps in the CLI package: they name the build, they do not change what it runs. */
const CLI_PACKAGE_STAMP_KEYS = new Set(['version', 'commit', 'buildTime', 'builtAt', 'timestamp'])

/** The CLI package with its release stamps removed and its keys in a fixed order. */
export function normalizeOrcadCliPackage(bytes) {
  const parsed = JSON.parse(bytes.toString('utf8'))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${ORCAD_CLI_PACKAGE_FILENAME} is not a JSON object`)
  }
  const kept = Object.keys(parsed)
    .filter((key) => !CLI_PACKAGE_STAMP_KEYS.has(key))
    .sort()
    .map((key) => [key, parsed[key]])
  return Buffer.from(JSON.stringify(Object.fromEntries(kept)))
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

/** Every file under `dir`, slash-relative and sorted, so the digest is the same on every OS. */
function treeFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort()
}

/**
 * Computes the fingerprint over a slot's files. `readArtifact` answers a slot-relative file's
 * bytes, or null when it is absent (only the optional browser may be). `skillsDir`, when given,
 * adds the official skills tree: a server pins skill installs to its build commit, so a skills
 * change must reach it even if no bundle byte moved.
 */
export function computeOrcadFunctionFingerprint({
  target,
  readArtifact,
  agentBrowserFilename,
  skillsDir
}) {
  const hash = createHash('sha256')
  hash.update(`${ORCAD_FUNCTION_FINGERPRINT_SCHEME}\n${target}\n`)
  for (const filename of orcadArtifactFilenames(target)) {
    const bytes = readArtifact(filename)
    if (!bytes) {
      throw new Error(`orcad function fingerprint: ${filename} is missing`)
    }
    const content =
      filename === ORCAD_CLI_PACKAGE_FILENAME ? normalizeOrcadCliPackage(bytes) : bytes
    hash.update(`file ${filename} ${sha256(content)}\n`)
  }
  const browser = agentBrowserFilename ? readArtifact(agentBrowserFilename) : null
  if (browser) {
    hash.update(`browser ${agentBrowserFilename} ${sha256(browser)}\n`)
  }
  if (skillsDir && existsSync(skillsDir)) {
    for (const file of treeFiles(skillsDir)) {
      hash.update(`skill ${file} ${sha256(readFileSync(join(skillsDir, ...file.split('/'))))}\n`)
    }
  }
  return hash.digest('hex')
}

/** The fingerprint of a built slot directory (`out/orcad` or a template's per-target view). */
export function computeOrcadSlotFingerprint(
  artifactDir,
  { target, agentBrowserFilename, skillsDir }
) {
  return computeOrcadFunctionFingerprint({
    target,
    agentBrowserFilename,
    skillsDir,
    readArtifact: (filename) => {
      const path = join(artifactDir, ...filename.split('/'))
      return existsSync(path) ? readFileSync(path) : null
    }
  })
}
