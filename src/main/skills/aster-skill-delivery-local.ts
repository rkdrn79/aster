// Aster's skills on this host: the desktop at startup and on a Settings change, orcad on a server
// at its start (so after every auto-update too), and each Claude account profile folder.
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  rmdir,
  stat,
  writeFile
} from 'node:fs/promises'
import { homedir, userInfo } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { getAppEnvironment, hasAppEnvironment } from '../../shared/app-environment'
import {
  normalizeOptionalAsterSkills,
  type AsterSkillGlobalSettings
} from '../../shared/aster-skill-catalog'
import {
  deliverAsterSkills,
  type SkillDeliveryFs,
  type SkillDeliveryRoot,
  type SkillEntryKind,
  type SkillRootReport
} from './aster-skill-delivery'
import { buildAsterSkillPayload, type AsterSkillPayload } from './aster-skill-payload'

function isMissing(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  )
}

async function entryKind(path: string): Promise<SkillEntryKind | null> {
  try {
    const details = await lstat(path)
    return details.isSymbolicLink()
      ? 'link'
      : details.isDirectory()
        ? 'dir'
        : details.isFile()
          ? 'file'
          : 'other'
  } catch (error) {
    if (isMissing(error)) {
      return null
    }
    throw error
  }
}

export function createLocalSkillFs(): SkillDeliveryFs {
  return {
    async readText(path) {
      try {
        return await readFile(path, 'utf8')
      } catch (error) {
        if (isMissing(error)) {
          return null
        }
        throw error
      }
    },
    async writeText(path, content) {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, content, 'utf8')
    },
    async list(dir) {
      try {
        const entries = await readdir(dir, { withFileTypes: true })
        return entries.map((entry) => ({
          name: entry.name,
          kind: entry.isSymbolicLink()
            ? 'link'
            : entry.isDirectory()
              ? 'dir'
              : entry.isFile()
                ? 'file'
                : 'other'
        }))
      } catch (error) {
        if (isMissing(error)) {
          return null
        }
        throw error
      }
    },
    kind: entryKind,
    async makeDir(path) {
      await mkdir(path, { recursive: true })
    },
    async rename(from, to) {
      await rename(from, to)
    },
    async remove(path) {
      // Why lstat first: rm never follows a link, but a missing path must stay quiet.
      if ((await entryKind(path)) !== null) {
        await rm(path, { recursive: true, force: true })
      }
    }
  }
}

/** The installable set for `settings`, from the guides bundled with this app. */
export async function loadAsterSkillPayload(
  settings: AsterSkillGlobalSettings | null | undefined
): Promise<AsterSkillPayload> {
  // Why lazy: the guide table is large and most processes never install skills.
  const [{ BUNDLED_SKILL_GUIDES }, { LEGACY_GUIDE_TOPICS }, { RETIRED_SKILL_NAMES }] =
    await Promise.all([
      import('../../cli/bundled-skill-guides'),
      import('../../cli/bundled-legacy-skill-topics'),
      import('../../cli/handlers/retired-skill-cleanup')
    ])
  return buildAsterSkillPayload(
    BUNDLED_SKILL_GUIDES,
    normalizeOptionalAsterSkills(settings?.optionalAsterSkills),
    [...RETIRED_SKILL_NAMES, ...LEGACY_GUIDE_TOPICS.map((topic) => topic.name)]
  )
}

function pathInside(child: string, parent: string): boolean {
  const from = relative(resolve(parent), resolve(child))
  return from === '' || (!from.startsWith('..') && !isAbsolute(from))
}

/** The account's own home folder, which `$HOME` cannot redirect; null when the system will not say. */
function accountHome(): string | null {
  try {
    return userInfo().homedir
  } catch {
    return null
  }
}

/**
 * Why a test run never installs into a home it did not name: the startup paths (orcad start,
 * desktop start, a Settings save) call this installer with the default `homedir()`, so a test that
 * only reaches startup used to fill the developer's real ~/.claude/skills and ~/.agents/skills.
 * Under vitest (`VITEST` is set) delivery does nothing unless the caller passes its own home, and
 * even then never into the account's real home. Outside vitest nothing changes.
 */
export function skillDeliveryBlockedByTests(
  home: string | undefined,
  roots: readonly SkillDeliveryRoot[] = []
): boolean {
  if (!process.env.VITEST) {
    return false
  }
  if (home === undefined) {
    return true
  }
  const real = accountHome()
  if (real === null) {
    return false
  }
  // Why these folders: a test may keep a temporary home under the user's home folder, which is
  // fine; only the real home itself and the agents' own folders in it are off limits.
  const protectedFolders = ['.claude', '.agents', '.codex', '.gemini', '.pi', '.aster'].map(
    (folder) => join(real, folder)
  )
  return (
    resolve(home) === resolve(real) ||
    [home, ...roots.map((root) => root.dir)].some((path) =>
      protectedFolders.some((folder) => pathInside(path, folder))
    )
  )
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

/**
 * The roots to fill under `home`: Claude's when Claude has a config folder here, the shared one
 * when Codex, Gemini or Pi does. Never a folder for an agent that is not on this host, and never
 * ~/.gemini/skills (Gemini reads ~/.agents/skills too, and both would list twice).
 */
export async function skillRootsUnder(home: string): Promise<SkillDeliveryRoot[]> {
  const roots: SkillDeliveryRoot[] = []
  if (await isDirectory(join(home, '.claude'))) {
    roots.push({ kind: 'claude', dir: join(home, '.claude', 'skills') })
  }
  for (const folder of ['.agents', '.codex', '.gemini', join('.pi', 'agent')]) {
    if (await isDirectory(join(home, folder))) {
      roots.push({ kind: 'agents', dir: join(home, '.agents', 'skills') })
      break
    }
  }
  return roots
}

function appVersion(): string {
  return hasAppEnvironment() ? getAppEnvironment().getVersion() : 'dev'
}

const LOCK_STALE_MS = 60_000
const LOCK_WAIT_MS = 5_000

/** One installer per home at a time, across Aster processes (two profiles, desktop and CLI). */
async function withHomeLock<T>(home: string, run: () => Promise<T>): Promise<T | null> {
  const lock = join(home, '.aster', 'skills-manifest.lock')
  await mkdir(dirname(lock), { recursive: true })
  const started = Date.now()
  for (;;) {
    try {
      await mkdir(lock)
      break
    } catch {
      const age = await stat(lock).then(
        (details) => Date.now() - details.mtimeMs,
        () => 0
      )
      if (age > LOCK_STALE_MS) {
        await rmdir(lock).catch(() => {})
        continue
      }
      if (Date.now() - started > LOCK_WAIT_MS) {
        return null
      }
      await new Promise((done) => setTimeout(done, 100))
    }
  }
  try {
    return await run()
  } finally {
    await rmdir(lock).catch(() => {})
  }
}

let tail: Promise<unknown> = Promise.resolve()

function serialized<T>(work: () => Promise<T>): Promise<T> {
  const next = tail.then(work, work)
  tail = next.catch(() => {})
  return next
}

/** Installs into `roots` under `home`, one run at a time in this process. Never throws. */
export function deliverAsterSkillsTo(
  home: string,
  roots: readonly SkillDeliveryRoot[],
  settings: AsterSkillGlobalSettings | null | undefined
): Promise<SkillRootReport[]> {
  return serialized(async () => {
    if (roots.length === 0 || skillDeliveryBlockedByTests(home, roots)) {
      return []
    }
    try {
      const payload = await loadAsterSkillPayload(settings)
      const reports = await withHomeLock(home, () =>
        deliverAsterSkills(createLocalSkillFs(), { home, roots, payload, appVersion: appVersion() })
      )
      if (reports === null) {
        console.warn(
          `[skills] Another Aster install holds ${home}/.aster; skills left for the next start`
        )
      }
      for (const report of reports ?? []) {
        if (report.outcome === 'failed') {
          console.warn(`[skills] Aster skills not installed in ${report.dir}: ${report.detail}`)
        }
      }
      return reports ?? []
    } catch (error) {
      console.warn('[skills] Aster skill install failed:', error)
      return []
    }
  })
}

/** This host's home: ~/.claude/skills and ~/.agents/skills. */
export async function deliverLocalAsterSkills(
  settings: AsterSkillGlobalSettings | null | undefined,
  home?: string
): Promise<SkillRootReport[]> {
  if (skillDeliveryBlockedByTests(home)) {
    return []
  }
  const target = home ?? homedir()
  return deliverAsterSkillsTo(target, await skillRootsUnder(target), settings)
}

/** After a Settings save: the optional set changed, so this host's folders follow it. */
export function redeliverAsterSkillsIfChanged(
  before: AsterSkillGlobalSettings,
  after: AsterSkillGlobalSettings
): void {
  const previous = normalizeOptionalAsterSkills(before.optionalAsterSkills).join(',')
  if (previous !== normalizeOptionalAsterSkills(after.optionalAsterSkills).join(',')) {
    void deliverLocalAsterSkills(after)
  }
}

async function sameDirectory(left: string, right: string): Promise<boolean> {
  try {
    return (await realpath(left)) === (await realpath(right))
  } catch {
    return resolve(left) === resolve(right)
  }
}

/**
 * A Claude account profile folder. Its `skills` usually links to ~/.claude/skills (profile
 * setup links shared folders), which the home install already fills; only a folder of its own
 * gets a copy.
 */
export async function deliverAsterSkillsToClaudeConfigDir(
  configDir: string,
  settings: AsterSkillGlobalSettings | null | undefined,
  homeOverride?: string
): Promise<SkillRootReport[]> {
  if (skillDeliveryBlockedByTests(homeOverride)) {
    return []
  }
  const home = homeOverride ?? homedir()
  const dir = join(configDir, 'skills')
  if (await sameDirectory(dir, join(home, '.claude', 'skills'))) {
    return []
  }
  return deliverAsterSkillsTo(home, [{ kind: 'claude', dir }], settings)
}
