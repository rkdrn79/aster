import { mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RETIRED_SKILL_NAMES } from '../../cli/handlers/retired-skill-cleanup'
import { manifestPath } from './aster-skill-delivery'
import { deliverLocalAsterSkills } from './aster-skill-delivery-local'

// A start that froze or died mid-install (the main process waiting on a macOS Keychain prompt)
// leaves a held lock, a staging folder, retired copies and no manifest. The next start has to finish
// the job from that state.
let home: string

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'aster-skill-interrupted-'))
  await mkdir(join(home, '.claude'), { recursive: true })
  await mkdir(join(home, '.agents'), { recursive: true })
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

async function oldAsterCopy(skills: string, name: string): Promise<void> {
  await mkdir(join(skills, name), { recursive: true })
  await writeFile(
    join(skills, name, 'SKILL.md'),
    `---\nname: ${name}\ndescription: An older Aster release's copy.\n---\n\n# ${name}\n`
  )
}

describe('the start after an interrupted skill install', () => {
  it('retires the legacy copies, sweeps the staging folder, frees the lock and writes the manifest', async () => {
    const agentSkills = join(home, '.agents', 'skills')
    for (const name of RETIRED_SKILL_NAMES) {
      await oldAsterCopy(agentSkills, name)
    }
    await oldAsterCopy(agentSkills, 'aster-orchestration')
    await oldAsterCopy(join(home, '.agents', '.aster-skills-staging-1000-abc123'), 'aster-runs')
    const lock = join(home, '.aster', 'skills-manifest.lock')
    await mkdir(lock, { recursive: true })
    const wayBack = new Date(Date.now() - 5 * 60_000)
    await utimes(lock, wayBack, wayBack)

    const reports = await deliverLocalAsterSkills({}, home)

    expect(reports.map((report) => report.outcome)).toEqual(['installed', 'installed'])
    const agentFolders = await readdir(agentSkills)
    for (const name of RETIRED_SKILL_NAMES) {
      expect(agentFolders, name).not.toContain(name)
    }
    expect(agentFolders).toEqual(expect.arrayContaining(['aster-core', 'aster-runs']))
    expect((await readdir(join(home, '.agents'))).sort()).toEqual(['skills'])
    await expect(stat(lock)).rejects.toThrow()
    expect(
      JSON.parse(await readFile(manifestPath(home), 'utf8')).roots[agentSkills].skills
    ).toContain('aster-runs')
  })

  it('then leaves a settled home alone', async () => {
    await deliverLocalAsterSkills({}, home)
    const again = await deliverLocalAsterSkills({}, home)
    expect(again.map((report) => report.outcome)).toEqual(['unchanged', 'unchanged'])
  })
})
