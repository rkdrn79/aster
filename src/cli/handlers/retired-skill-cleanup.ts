import { lstat, readFile, readdir, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { SKILL_INSTALL_PROVIDERS } from '../../shared/skill-install-providers'

/** Skill packages that no longer ship; copies of them in the user's agent folders are removed. */
export const RETIRED_SKILL_NAMES: readonly string[] = [
  'aster-gpu',
  'aster-research-start',
  'aster-research-track',
  'aster-research-verify'
]

export type RetiredSkillCleanup = { removed: string[]; kept: string[] }

function globalSkillRoots(home: string, environment: NodeJS.ProcessEnv): string[] {
  const roots = [join(home, '.agents', 'skills')]
  for (const provider of SKILL_INSTALL_PROVIDERS) {
    const relocated = provider.homeEnv ? environment[provider.homeEnv] : undefined
    if (relocated) {
      roots.push(join(relocated, 'skills'))
    } else if (provider.globalSegments) {
      roots.push(join(home, ...provider.globalSegments))
    }
  }
  return [...new Set(roots)]
}

async function isPristineCopy(directory: string, name: string): Promise<boolean> {
  const entries = await readdir(directory).catch(() => null)
  if (!entries || entries.length !== 1 || entries[0] !== 'SKILL.md') {
    return false
  }
  const skill = await readFile(join(directory, 'SKILL.md'), 'utf8').catch(() => '')
  return new RegExp(`^---\\r?\\n(?:[^\\n]*\\r?\\n)*?name:\\s*${name}\\s*\\r?\\n`).test(skill)
}

// Why: only a link or an untouched generated copy is removed; a directory the user edited stays.
async function removeIfRetiredCopy(
  target: string,
  name: string
): Promise<'removed' | 'kept' | null> {
  const details = await lstat(target).catch(() => null)
  if (!details) {
    return null
  }
  if (details.isSymbolicLink()) {
    await unlink(target)
    return 'removed'
  }
  if (details.isDirectory() && (await isPristineCopy(target, name))) {
    await rm(target, { recursive: true })
    return 'removed'
  }
  return 'kept'
}

async function dropLockEntry(lockPath: string, names: readonly string[]): Promise<void> {
  const parsed: unknown = JSON.parse(await readFile(lockPath, 'utf8').catch(() => 'null'))
  if (!parsed || typeof parsed !== 'object' || !('skills' in parsed)) {
    return
  }
  const skills = parsed.skills
  if (!skills || typeof skills !== 'object' || Array.isArray(skills)) {
    return
  }
  const present = names.filter((name) => name in skills)
  if (present.length === 0) {
    return
  }
  for (const name of present) {
    Reflect.deleteProperty(skills, name)
  }
  const temporary = `${lockPath}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8')
  await rename(temporary, lockPath)
}

export async function removeRetiredSkillCopies(
  home = homedir(),
  environment: NodeJS.ProcessEnv = process.env
): Promise<RetiredSkillCleanup> {
  const result: RetiredSkillCleanup = { removed: [], kept: [] }
  const settled: string[] = []
  for (const name of RETIRED_SKILL_NAMES) {
    let stillThere = false
    for (const root of globalSkillRoots(home, environment)) {
      const target = join(root, name)
      const outcome = await removeIfRetiredCopy(target, name).catch(() => 'kept' as const)
      if (outcome === 'removed') {
        result.removed.push(target)
      } else if (outcome === 'kept') {
        result.kept.push(target)
        stillThere = true
      }
    }
    if (!stillThere) {
      settled.push(name)
    }
  }
  const stateHome = environment.XDG_STATE_HOME
  const lockPath = stateHome
    ? join(stateHome, 'skills', '.skill-lock.json')
    : join(home, '.agents', '.skill-lock.json')
  await dropLockEntry(lockPath, settled).catch(() => undefined)
  return result
}

/** The install handlers' hook: removes retired copies from the real home and says what went. */
export async function cleanUpRetiredSkills(): Promise<void> {
  const { removed } = await removeRetiredSkillCopies()
  for (const copy of removed) {
    process.stderr.write(`Removed retired skill copy: ${copy}\n`)
  }
}
