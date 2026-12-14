import { readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import {
  parseClaudeCliVersion,
  probeClaudeCliVersion,
  probeRecentClaudeCliVersion
} from './claude-hook-event-versions'

const CLAUDE_PACKAGE_NAME = '@anthropic-ai/claude-code'
// Native installer: .../claude/versions/<version>; Homebrew cask: .../claude-code/<version>/claude.
const VERSION_FOLDER_PARENTS = new Set(['claude', 'claude-code', 'versions'])

function exactVersion(name: string): string | null {
  const stem = name.replace(/\.exe$/i, '')
  return parseClaudeCliVersion(stem) === stem ? stem : null
}

async function packageVersion(folder: string): Promise<string | null> {
  try {
    const manifest: unknown = JSON.parse(await readFile(path.join(folder, 'package.json'), 'utf8'))
    if (
      manifest &&
      typeof manifest === 'object' &&
      'name' in manifest &&
      manifest.name === CLAUDE_PACKAGE_NAME &&
      'version' in manifest &&
      typeof manifest.version === 'string'
    ) {
      return parseClaudeCliVersion(manifest.version)
    }
  } catch {
    // No readable package manifest here.
  }
  return null
}

/**
 * The version a Claude install names about itself, read without running it: the native
 * installer's version-named binary, a Homebrew cask folder, or the npm package manifest.
 */
export async function readClaudeVersionFromInstall(executablePath: string): Promise<string | null> {
  let resolved: string
  try {
    resolved = await realpath(executablePath)
  } catch {
    return null
  }
  const folder = path.dirname(resolved)
  const named =
    exactVersion(path.basename(resolved)) ??
    (VERSION_FOLDER_PARENTS.has(path.basename(path.dirname(folder)))
      ? exactVersion(path.basename(folder))
      : null)
  if (named) {
    return named
  }
  for (const candidate of [
    folder,
    path.dirname(folder),
    path.join(folder, 'node_modules', CLAUDE_PACKAGE_NAME)
  ]) {
    const version = await packageVersion(candidate)
    if (version) {
      return version
    }
  }
  return null
}

type ResolveOptions = {
  /** A launch under load (cold network disk) can need longer than the startup default. */
  timeoutMs?: number
  probe?: typeof probeClaudeCliVersion
  readFromInstall?: typeof readClaudeVersionFromInstall
}

/**
 * The version hook installs gate on. Running `--version` first because it is what Claude says
 * about itself; the install layout answers when that run times out or fails, which on a busy
 * host (a network home, a first run under a security scan) is far likelier than a wrong layout.
 */
export async function resolveClaudeCliVersion(
  executablePath: string,
  options: ResolveOptions = {}
): Promise<string | null> {
  const probe = options.probe ?? probeClaudeCliVersion
  const read = options.readFromInstall ?? readClaudeVersionFromInstall
  return (await probe(executablePath, undefined, options.timeoutMs)) ?? (await read(executablePath))
}

/**
 * For callers that run before every launch: the remembered probe (a miss is remembered for
 * minutes, so the install layout answers meanwhile).
 */
export async function resolveRecentClaudeCliVersion(
  executablePath: string
): Promise<string | null> {
  return (
    (await probeRecentClaudeCliVersion(executablePath)) ??
    (await readClaudeVersionFromInstall(executablePath))
  )
}
