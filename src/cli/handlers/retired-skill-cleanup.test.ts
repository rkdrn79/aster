import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { removeRetiredSkillCopies } from './retired-skill-cleanup'

describe('removeRetiredSkillCopies', () => {
  let home: string | null = null
  afterEach(() => {
    if (home) {
      rmSync(home, { recursive: true, force: true })
      home = null
    }
  })

  function writeCopy(root: string, name: string, extra?: string): string {
    const directory = join(root, name)
    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, 'SKILL.md'), `---\nname: ${name}\ndescription: x\n---\n`)
    if (extra) {
      writeFileSync(join(directory, extra), 'mine\n')
    }
    return directory
  }

  it('removes a generated copy and a link, keeps an edited copy, and drops the lock entry', async () => {
    home = mkdtempSync(join(tmpdir(), 'retired-skills-'))
    const agents = join(home, '.agents', 'skills')
    const claude = join(home, '.claude', 'skills')
    const target = writeCopy(join(home, 'elsewhere'), 'aster-research-track')
    mkdirSync(claude, { recursive: true })
    writeCopy(agents, 'aster-research-track')
    symlinkSync(target, join(claude, 'aster-research-track'))
    writeCopy(join(agents), 'aster-core')
    writeFileSync(
      join(home, '.agents', '.skill-lock.json'),
      JSON.stringify({ version: 3, skills: { 'aster-research-track': {}, 'aster-core': {} } })
    )

    const result = await removeRetiredSkillCopies(home, {})

    expect(result.removed.sort()).toEqual([
      join(agents, 'aster-research-track'),
      join(claude, 'aster-research-track')
    ])
    expect(existsSync(join(agents, 'aster-core', 'SKILL.md'))).toBe(true)
    expect(existsSync(join(target, 'SKILL.md'))).toBe(true)
    const lock = JSON.parse(readFileSync(join(home, '.agents', '.skill-lock.json'), 'utf8'))
    expect(Object.keys(lock.skills)).toEqual(['aster-core'])
  })

  it('leaves a copy the user edited, and its lock entry', async () => {
    home = mkdtempSync(join(tmpdir(), 'retired-skills-'))
    const agents = join(home, '.agents', 'skills')
    const edited = writeCopy(agents, 'aster-research-track', 'notes.md')
    writeFileSync(
      join(home, '.agents', '.skill-lock.json'),
      JSON.stringify({ version: 3, skills: { 'aster-research-track': {} } })
    )

    const result = await removeRetiredSkillCopies(home, {})

    expect(result.kept).toEqual([edited])
    expect(lstatSync(join(edited, 'notes.md')).isFile()).toBe(true)
    expect(readFileSync(join(home, '.agents', '.skill-lock.json'), 'utf8')).toContain(
      'aster-research-track'
    )
  })

  it('does nothing when no retired copy exists', async () => {
    home = mkdtempSync(join(tmpdir(), 'retired-skills-'))
    expect(await removeRetiredSkillCopies(home, {})).toEqual({ removed: [], kept: [] })
  })
})
