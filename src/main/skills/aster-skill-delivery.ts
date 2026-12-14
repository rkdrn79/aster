// Installs Aster's skills into each agent's skill folder on one host, through a small file-system
// interface so the desktop (node:fs) and SSH or WSL hosts (SFTP) share one algorithm. Spec
// section 6: stage outside the skills root and rename into place, keep the manifest at
// ~/.aster/skills-manifest.json (never inside a skills root), touch only Aster-owned aster-* folders.
import type {
  AsterSkillPackage,
  AsterSkillPayload,
  AsterSkillRootKind
} from './aster-skill-payload'

export type SkillEntryKind = 'dir' | 'file' | 'link' | 'other'

/** POSIX paths on the target host. Every method fails by throwing; `null` means absent. */
export type SkillDeliveryFs = {
  readText(path: string): Promise<string | null>
  /** Creates parent folders. */
  writeText(path: string, content: string): Promise<void>
  list(dir: string): Promise<{ name: string; kind: SkillEntryKind }[] | null>
  kind(path: string): Promise<SkillEntryKind | null>
  /** Creates the folder and its parents; an existing folder is fine. */
  makeDir(path: string): Promise<void>
  rename(from: string, to: string): Promise<void>
  /** A link is unlinked, never followed; a folder goes with everything in it. */
  remove(path: string): Promise<void>
}

export type SkillDeliveryRoot = { kind: AsterSkillRootKind; dir: string }

export const ASTER_SKILLS_MANIFEST_SCHEMA = 'aster_skills_manifest/v1'

export type AsterSkillsManifest = {
  schema: typeof ASTER_SKILLS_MANIFEST_SCHEMA
  appVersion: string
  updatedAt: string
  roots: Record<
    string,
    { kind: AsterSkillRootKind; skills: string[]; digest: string; installedAt: string }
  >
}

export type SkillRootReport = {
  dir: string
  kind: AsterSkillRootKind
  outcome: 'unchanged' | 'installed' | 'failed'
  installed: string[]
  removed: string[]
  kept: string[]
  detail?: string
}

function join(...parts: string[]): string {
  return parts.join('/').replace(/\/{2,}/g, '/')
}

function parentOf(path: string): string {
  const index = path.replace(/\/+$/, '').lastIndexOf('/')
  return index <= 0 ? '/' : path.slice(0, index)
}

export function manifestPath(home: string): string {
  return join(home, '.aster', 'skills-manifest.json')
}

function emptyManifest(appVersion: string): AsterSkillsManifest {
  return { schema: ASTER_SKILLS_MANIFEST_SCHEMA, appVersion, updatedAt: '', roots: {} }
}

export function parseManifest(text: string | null, appVersion: string): AsterSkillsManifest {
  if (!text) {
    return emptyManifest(appVersion)
  }
  try {
    const value: unknown = JSON.parse(text)
    if (
      value &&
      typeof value === 'object' &&
      'schema' in value &&
      value.schema === ASTER_SKILLS_MANIFEST_SCHEMA &&
      'roots' in value &&
      value.roots &&
      typeof value.roots === 'object'
    ) {
      const roots: AsterSkillsManifest['roots'] = {}
      for (const [dir, raw] of Object.entries(value.roots)) {
        if (
          raw &&
          typeof raw === 'object' &&
          'skills' in raw &&
          Array.isArray(raw.skills) &&
          'kind' in raw &&
          (raw.kind === 'claude' || raw.kind === 'agents')
        ) {
          roots[dir] = {
            kind: raw.kind,
            skills: raw.skills.filter((name): name is string => typeof name === 'string'),
            digest: 'digest' in raw && typeof raw.digest === 'string' ? raw.digest : '',
            installedAt:
              'installedAt' in raw && typeof raw.installedAt === 'string' ? raw.installedAt : ''
          }
        }
      }
      return { ...emptyManifest(appVersion), roots }
    }
  } catch {
    // A torn or foreign manifest owns nothing; known names still identify Aster's folders.
  }
  return emptyManifest(appVersion)
}

/** An Aster folder no manifest lists: a link (older installs linked into the app) or our copy. */
async function looksLikeAsterCopy(
  fs: SkillDeliveryFs,
  path: string,
  name: string,
  kind: SkillEntryKind
): Promise<boolean> {
  if (kind === 'link') {
    return true
  }
  if (kind !== 'dir') {
    return false
  }
  const skill = await fs.readText(join(path, 'SKILL.md')).catch(() => null)
  return (
    skill !== null &&
    new RegExp(`^---\\r?\\n(?:[^\\n]*\\r?\\n)*?name:\\s*${name}\\s*\\r?\\n`).test(skill)
  )
}

async function writePackage(
  fs: SkillDeliveryFs,
  dir: string,
  pkg: AsterSkillPackage
): Promise<void> {
  for (const file of pkg.files) {
    await fs.writeText(join(dir, file.path), file.content)
  }
}

async function isComplete(
  fs: SkillDeliveryFs,
  root: string,
  pkg: AsterSkillPackage
): Promise<boolean> {
  return (await fs.kind(join(root, pkg.name, 'SKILL.md'))) === 'file'
}

/**
 * One root: write the packages through a staging folder beside the root, swap each into place,
 * then drop Aster folders this version no longer ships. Anything not Aster's is never touched.
 */
async function deliverRoot(
  fs: SkillDeliveryFs,
  root: SkillDeliveryRoot,
  payload: AsterSkillPayload,
  manifest: AsterSkillsManifest,
  stamp: string
): Promise<SkillRootReport> {
  const target = payload[root.kind]
  const previous = manifest.roots[root.dir]
  const report: SkillRootReport = {
    dir: root.dir,
    kind: root.kind,
    outcome: 'unchanged',
    installed: [],
    removed: [],
    kept: []
  }
  const shipped = new Set(target.packages.map((pkg) => pkg.name))
  const entries = (await fs.list(root.dir)) ?? []
  const owned = new Set(previous?.skills ?? [])
  let complete = previous?.digest === target.digest
  if (complete) {
    for (const pkg of target.packages) {
      if (!(await isComplete(fs, root.dir, pkg))) {
        complete = false
        break
      }
    }
  }
  const stale = entries.filter(
    (entry) =>
      !shipped.has(entry.name) && (owned.has(entry.name) || payload.knownNames.has(entry.name))
  )
  if (complete && stale.length === 0) {
    return report
  }
  const staging = join(parentOf(root.dir), `${STAGING_PREFIX}${stamp}`)
  try {
    if (!complete) {
      for (const pkg of target.packages) {
        const live = join(root.dir, pkg.name)
        const existing = entries.find((entry) => entry.name === pkg.name)
        if (
          existing &&
          !owned.has(pkg.name) &&
          !(await looksLikeAsterCopy(fs, live, pkg.name, existing.kind))
        ) {
          // Why: a folder with our name that we did not write and that is not our copy is the
          // person's own; leave it and say so.
          report.kept.push(pkg.name)
          continue
        }
        const staged = join(staging, pkg.name)
        await writePackage(fs, staged, pkg)
        if (existing) {
          const aside = join(staging, `${pkg.name}.previous`)
          await fs.rename(live, aside)
        }
        await fs.makeDir(root.dir)
        await fs.rename(staged, live)
        report.installed.push(pkg.name)
      }
    }
    for (const entry of stale) {
      const path = join(root.dir, entry.name)
      if (owned.has(entry.name) || (await looksLikeAsterCopy(fs, path, entry.name, entry.kind))) {
        await fs.remove(path)
        report.removed.push(entry.name)
      } else {
        report.kept.push(entry.name)
      }
    }
    report.outcome = 'installed'
  } catch (error) {
    report.outcome = 'failed'
    report.detail = error instanceof Error ? error.message : String(error)
  } finally {
    await fs.remove(staging).catch(() => {})
  }
  return report
}

const STAGING_PREFIX = '.aster-skills-staging-'
// Why 10 minutes: the host lock already admits one installer at a time, so a staging folder found
// under it is a run that was cut short; the margin covers a lock taken over from a slow holder.
const STAGING_LEFTOVER_MS = 10 * 60_000

/** Drops staging folders an interrupted run left beside the roots (they hold only Aster's copies). */
async function removeLeftoverStaging(
  fs: SkillDeliveryFs,
  roots: readonly SkillDeliveryRoot[],
  nowMs: number
): Promise<void> {
  for (const parent of new Set(roots.map((root) => parentOf(root.dir)))) {
    const entries = (await fs.list(parent).catch(() => null)) ?? []
    for (const entry of entries) {
      const started = entry.name.startsWith(STAGING_PREFIX)
        ? Number.parseInt(entry.name.slice(STAGING_PREFIX.length), 10)
        : Number.NaN
      if (
        entry.kind === 'dir' &&
        Number.isFinite(started) &&
        nowMs - started > STAGING_LEFTOVER_MS
      ) {
        await fs.remove(join(parent, entry.name)).catch(() => {})
      }
    }
  }
}

export type DeliverAsterSkillsOptions = {
  home: string
  roots: readonly SkillDeliveryRoot[]
  payload: AsterSkillPayload
  appVersion: string
  now?: () => Date
}

/**
 * Brings every root up to this app's skills and records the result in the manifest. Idempotent:
 * a root whose digest and folders already match is left alone, so it is cheap on every start.
 */
export async function deliverAsterSkills(
  fs: SkillDeliveryFs,
  options: DeliverAsterSkillsOptions
): Promise<SkillRootReport[]> {
  const now = options.now ?? (() => new Date())
  const file = manifestPath(options.home)
  const manifest = parseManifest(await fs.readText(file).catch(() => null), options.appVersion)
  const stamp = `${now().getTime()}-${Math.random().toString(36).slice(2, 8)}`
  const reports: SkillRootReport[] = []
  await removeLeftoverStaging(fs, options.roots, now().getTime())
  for (const root of options.roots) {
    const report = await deliverRoot(fs, root, options.payload, manifest, stamp)
    reports.push(report)
    if (report.outcome === 'failed') {
      continue
    }
    const kept = new Set(report.kept)
    manifest.roots[root.dir] = {
      kind: root.kind,
      skills: options.payload[root.kind].packages
        .map((pkg) => pkg.name)
        .filter((name) => !kept.has(name)),
      digest: options.payload[root.kind].digest,
      installedAt:
        report.outcome === 'installed'
          ? now().toISOString()
          : (manifest.roots[root.dir]?.installedAt ?? now().toISOString())
    }
  }
  if (
    reports.some((report) => report.outcome === 'installed') ||
    manifest.appVersion !== options.appVersion
  ) {
    manifest.appVersion = options.appVersion
    manifest.updatedAt = now().toISOString()
    const temporary = `${file}.${now().getTime()}.tmp`
    await fs.writeText(temporary, `${JSON.stringify(manifest, null, 2)}\n`)
    await fs.rename(temporary, file)
  }
  return reports
}
