import { lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BundledSkillGuide } from '../../cli/bundled-skill-guides'
import { deliverAsterSkills, manifestPath } from './aster-skill-delivery'
import { createLocalSkillFs, skillRootsUnder } from './aster-skill-delivery-local'
import { buildAsterSkillPayload } from './aster-skill-payload'

function guide(name: string, extra: Partial<BundledSkillGuide['install']> = {}): BundledSkillGuide {
  const skill = `---\nname: ${name}\ndescription: Does ${name}. Use when x. Not for y (z).\n---\n\n# ${name}\n`
  return {
    name,
    description: `Does ${name}.`,
    markdown: skill,
    aliases: [],
    references: [{ name: 'intro', markdown: '# Intro\n' }],
    install: {
      claude: skill,
      agents: skill,
      openaiYaml: 'policy:\n  allow_implicit_invocation: true\n',
      userInvoked: false,
      withReferences: true,
      ...extra
    }
  }
}

const GUIDES = [guide('aster-writing'), guide('aster-jira'), guide('aster-figures')]

let home: string

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'aster-skill-delivery-'))
  await mkdir(join(home, '.claude'), { recursive: true })
  await mkdir(join(home, '.codex'), { recursive: true })
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

async function deliver(guides = GUIDES, optional: ('aster-jira' | 'aster-linear')[] = []) {
  return deliverAsterSkills(createLocalSkillFs(), {
    home,
    roots: await skillRootsUnder(home),
    payload: buildAsterSkillPayload(guides, optional, ['aster-research-track']),
    appVersion: '9.9.9',
    now: () => new Date('2026-12-14T00:00:00Z')
  })
}

const claudeSkills = () => join(home, '.claude', 'skills')
const agentSkills = () => join(home, '.agents', 'skills')

describe('Aster skill delivery', () => {
  it('fills both roots, leaves optional skills out and keeps the manifest outside them', async () => {
    const reports = await deliver()
    expect(reports.map((report) => [report.kind, report.outcome])).toEqual([
      ['claude', 'installed'],
      ['agents', 'installed']
    ])
    expect((await readdir(claudeSkills())).sort()).toEqual(['aster-figures', 'aster-writing'])
    expect(await readdir(join(agentSkills(), 'aster-writing'))).toEqual(
      expect.arrayContaining(['SKILL.md', 'agents', 'references'])
    )
    expect(await readdir(join(claudeSkills(), 'aster-writing'))).not.toContain('agents')
    const manifest = JSON.parse(await readFile(manifestPath(home), 'utf8'))
    expect(manifest.appVersion).toBe('9.9.9')
    expect(manifest.roots[claudeSkills()].skills).toEqual(['aster-writing', 'aster-figures'])
    expect(await readdir(claudeSkills())).not.toContain('manifest.json')
    expect((await readdir(join(home, '.claude'))).some((name) => name.includes('staging'))).toBe(
      false
    )
  })

  it('is a no-op when nothing changed, and repairs a deleted skill', async () => {
    await deliver()
    expect((await deliver()).map((report) => report.outcome)).toEqual(['unchanged', 'unchanged'])
    await rm(join(claudeSkills(), 'aster-figures'), { recursive: true })
    const [claude] = await deliver()
    expect(claude.outcome).toBe('installed')
    expect(await readdir(claudeSkills())).toContain('aster-figures')
  })

  it('removes stale Aster folders and old links, and never touches other skills', async () => {
    await mkdir(claudeSkills(), { recursive: true })
    await mkdir(join(claudeSkills(), 'gamma-tools'))
    await writeFile(
      join(claudeSkills(), 'gamma-tools', 'SKILL.md'),
      '---\nname: gamma-tools\n---\n'
    )
    const target = join(home, 'app', 'aster-research-track')
    await mkdir(target, { recursive: true })
    await writeFile(join(target, 'SKILL.md'), 'kept')
    await symlink(target, join(claudeSkills(), 'aster-research-track'))
    await mkdir(join(claudeSkills(), 'aster-mine'))
    await deliver(GUIDES, ['aster-jira'])
    expect(await readdir(claudeSkills())).toContain('aster-jira')
    const [claude] = await deliver(GUIDES, [])
    expect(claude.removed.sort()).toEqual(['aster-jira'])
    const names = (await readdir(claudeSkills())).sort()
    expect(names).toEqual(['aster-figures', 'aster-mine', 'aster-writing', 'gamma-tools'])
    // The link went; what it pointed at stays.
    expect(await readFile(join(target, 'SKILL.md'), 'utf8')).toBe('kept')
  })

  it('replaces an old link into the app with real files', async () => {
    const appCopy = join(home, 'Aster.app', 'skills', 'aster-writing')
    await mkdir(appCopy, { recursive: true })
    await writeFile(join(appCopy, 'SKILL.md'), '---\nname: aster-writing\n---\nold\n')
    await mkdir(claudeSkills(), { recursive: true })
    await symlink(appCopy, join(claudeSkills(), 'aster-writing'))
    await deliver()
    expect((await lstat(join(claudeSkills(), 'aster-writing'))).isSymbolicLink()).toBe(false)
    expect(await readFile(join(appCopy, 'SKILL.md'), 'utf8')).toContain('old')
  })

  it('keeps a same-named folder that is not an Aster copy', async () => {
    await mkdir(join(claudeSkills(), 'aster-figures'), { recursive: true })
    await writeFile(join(claudeSkills(), 'aster-figures', 'SKILL.md'), '# mine, no frontmatter\n')
    const [claude] = await deliver()
    expect(claude.kept).toEqual(['aster-figures'])
    expect(await readFile(join(claudeSkills(), 'aster-figures', 'SKILL.md'), 'utf8')).toBe(
      '# mine, no frontmatter\n'
    )
  })

  it('sweeps staging folders a cut-short run left, but not one that may still be running', async () => {
    await deliver()
    const fresh = `.aster-skills-staging-${Date.now()}-abc123`
    await mkdir(
      join(home, '.claude', '.aster-skills-staging-1000-old123', 'aster-writing.previous'),
      {
        recursive: true
      }
    )
    await mkdir(join(home, '.agents', '.aster-skills-staging-2000-old456'), { recursive: true })
    await mkdir(join(home, '.claude', fresh), { recursive: true })
    await mkdir(join(home, '.claude', '.aster-skills-staging-notes'), { recursive: true })

    await rm(join(claudeSkills(), 'aster-figures'), { recursive: true })
    await deliverAsterSkills(createLocalSkillFs(), {
      home,
      roots: await skillRootsUnder(home),
      payload: buildAsterSkillPayload(GUIDES, [], ['aster-research-track']),
      appVersion: '9.9.9'
    })

    expect((await readdir(join(home, '.claude'))).sort()).toEqual(
      [fresh, '.aster-skills-staging-notes', 'skills'].sort()
    )
    expect((await readdir(join(home, '.agents'))).sort()).toEqual(['skills'])
  })

  it('retires a legacy copy in the shared agents folder even with no manifest to say it is ours', async () => {
    await mkdir(join(agentSkills(), 'aster-research-track'), { recursive: true })
    await writeFile(
      join(agentSkills(), 'aster-research-track', 'SKILL.md'),
      '---\nname: aster-research-track\ndescription: Keep records.\n---\n\n# old\n'
    )
    const reports = await deliver()
    expect(reports.find((report) => report.kind === 'agents')?.removed).toEqual([
      'aster-research-track'
    ])
    expect(await readdir(agentSkills())).not.toContain('aster-research-track')
  })

  it('skips the root of an agent whose folder is not on the host', async () => {
    await rm(join(home, '.codex'), { recursive: true })
    expect((await skillRootsUnder(home)).map((root) => root.kind)).toEqual(['claude'])
  })
})
