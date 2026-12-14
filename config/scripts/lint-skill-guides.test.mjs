import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { RESEARCH_GUIDE_SOURCES } from './generate-bundled-skill-guides.mjs'
import { LIMITS, estimateTokens, lintSkillGuides } from './lint-skill-guides.mjs'

const projectDir = path.resolve(import.meta.dirname, '..', '..')
const temporaryDirectories = []

async function createFixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'aster-skill-lint-'))
  temporaryDirectories.push(root)
  const harness = path.join(root, 'src', 'research-harness')
  await mkdir(harness, { recursive: true })
  await Promise.all([
    cp(path.join(projectDir, 'src', 'research-harness', 'skills'), path.join(harness, 'skills'), {
      recursive: true
    }),
    ...['loop'].map((name) =>
      cp(path.join(projectDir, 'src', 'research-harness', name), path.join(harness, name), {
        recursive: true
      })
    ),
    cp(
      path.join(projectDir, 'src', 'research-harness', 'SKILL.md'),
      path.join(harness, 'SKILL.md')
    ),
    cp(path.join(projectDir, 'skill-guides'), path.join(root, 'skill-guides'), {
      recursive: true
    }),
    cp(
      path.join(projectDir, 'resources', 'native-chat-visuals'),
      path.join(root, 'resources', 'native-chat-visuals'),
      { recursive: true }
    ),
    cp(
      path.join(projectDir, 'config', 'skill-trigger-evals'),
      path.join(root, 'config', 'skill-trigger-evals'),
      {
        recursive: true
      }
    )
  ])
  return root
}

const skillPath = (root, name) =>
  path.join(root, 'src', 'research-harness', 'skills', name, 'SKILL.md')

async function rulesFor(root) {
  return (await lintSkillGuides(root)).findings.map((finding) => finding.rule)
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true }))
  )
})

describe('skill guide lint', () => {
  it('passes on the checked-in skills and keeps the listing budget', async () => {
    const { findings, skills, listing } = await lintSkillGuides(projectDir)
    expect(findings).toEqual([])
    expect(skills).toHaveLength(Object.keys(RESEARCH_GUIDE_SOURCES).length)
    expect(listing.count).toBeLessThanOrEqual(LIMITS.maxListedSkills)
    expect(listing.characters).toBeLessThanOrEqual(LIMITS.maxListingChars)
    expect(estimateTokens('abcd')).toBe(1)
  })

  it('fails when the listed skills exceed thirteen or 4,000 characters', async () => {
    const root = await createFixture()
    for (const name of ['aster-orchestration', 'aster-computer-use', 'aster-per-workspace-env']) {
      const file = path.join(root, 'skill-guides', `${name}.md`)
      await writeFile(
        file,
        (await readFile(file, 'utf8')).replace('disable-model-invocation: true\n', '')
      )
    }
    const core = skillPath(root, 'aster-core')
    const padded = `Records experiments for Aster. Use when ${'running and recording things '.repeat(40)}. Not for x (y).`
    await writeFile(
      core,
      (await readFile(core, 'utf8')).replace(
        /^description: .*$/mu,
        `description: ${JSON.stringify(padded)}`
      )
    )
    const rules = await rulesFor(root)
    expect(rules).toEqual(
      expect.arrayContaining(['listing/characters', 'listing/description', 'description/length'])
    )
  })

  it('checks reference frontmatter, size and onward links, and flags a stale allowance', async () => {
    const root = await createFixture()
    const references = path.join(
      root,
      'src',
      'research-harness',
      'skills',
      'aster-writing',
      'references'
    )
    await writeFile(
      path.join(references, 'self-critique.md'),
      '---\nsummary: Self critique of a draft.\nwhen: after a draft\ntriggers:\n  prompt: [critique]\n---\n# Self critique\n\nSee references/workflows.md.\n'
    )
    await writeFile(
      path.join(references, 'workflows.md'),
      '---\nsummary: x\nwhen: y\ntriggers:\n  bogus: [z]\n---\n# W\n'
    )
    // The one allowance left is the adopt skill's size; a small adopt skill makes it stale.
    const adopt = path.join(root, 'src', 'research-harness', 'SKILL.md')
    const adoptFrontmatter = /^---\n[\s\S]*?\n---\n/u.exec(await readFile(adopt, 'utf8'))?.[0]
    await writeFile(adopt, `${adoptFrontmatter}\n# Adopt\n`)
    const findings = (await lintSkillGuides(root)).findings
    const rules = findings.map((finding) => finding.rule)
    expect(rules).toEqual(
      expect.arrayContaining([
        'reference/onward-link',
        'reference/frontmatter',
        'lint/stale-allowance'
      ])
    )
    expect(
      findings.some(
        (finding) =>
          finding.rule === 'lint/stale-allowance' &&
          finding.message.includes('src/research-harness/SKILL.md')
      )
    ).toBe(true)
  })

  it('flags an over-long description, a late trigger and an oversized body', async () => {
    const root = await createFixture()
    const file = skillPath(root, 'aster-rebuttal')
    const text = await readFile(file, 'utf8')
    const longDescription = `Reviews are answered here. ${'word '.repeat(90)}`
    await writeFile(
      file,
      `${text.replace(/^description: .*$/mu, `description: ${JSON.stringify(longDescription)}`)}\n${'filler line\n'.repeat(520)}`
    )
    const rules = await rulesFor(root)
    expect(rules).toEqual(
      expect.arrayContaining(['description/length', 'description/trigger', 'size/lines'])
    )
  })

  it('flags a broken reference, an unknown section, an orphan reference and a retired skill name', async () => {
    const root = await createFixture()
    const file = skillPath(root, 'aster-core')
    const text = await readFile(file, 'utf8')
    await writeFile(
      file,
      `${text}\nRead \`references/missing-file.md\`, \`aster skills get aster-figures --reference nope\`, \`aster skills get aster-core --section "No such part"\` and \`aster-research-track\` and \`aster-unknown\`.\n`
    )
    await writeFile(
      path.join(path.dirname(file), 'references', 'stray.md'),
      '# Stray\n\nNobody points here.\n'
    )
    const findings = (await lintSkillGuides(root)).findings
    const rules = findings.map((finding) => finding.rule)
    expect(rules).toEqual(
      expect.arrayContaining([
        'reference/missing',
        'reference/orphan',
        'pointer/retired-skill',
        'pointer/unknown-skill'
      ])
    )
    expect(findings.filter((finding) => finding.rule === 'reference/missing')).toHaveLength(3)
  })

  it('flags a line copied between skills and a nested reference folder', async () => {
    const root = await createFixture()
    const core = await readFile(skillPath(root, 'aster-core'), 'utf8')
    const copied = core.split('\n').find((line) => line.length > 140 && !line.startsWith('|'))
    const file = skillPath(root, 'aster-writing')
    await writeFile(file, `${await readFile(file, 'utf8')}\n${copied}\n`)
    await mkdir(path.join(path.dirname(file), 'references', 'deeper'), { recursive: true })
    const rules = await rulesFor(root)
    expect(rules).toContain('body/duplicate')
    expect(rules).toContain('reference/nested')
  })

  it('requires model-invoked skills to be routed and loop and adopt to stay user-invoked', async () => {
    const root = await createFixture()
    const loop = path.join(root, 'src', 'research-harness', 'loop', 'SKILL.md')
    await writeFile(
      loop,
      (await readFile(loop, 'utf8')).replace('disable-model-invocation: true\n', '')
    )
    const routing = path.join(root, 'src', 'research-harness', 'skills', 'routing.yaml')
    const entries = (await readFile(routing, 'utf8')).split(/^(?=- skill: )/mu)
    await writeFile(
      routing,
      entries.filter((entry) => !entry.startsWith('- skill: aster-rebuttal')).join('')
    )
    const findings = (await lintSkillGuides(root)).findings
    expect(findings.map((finding) => finding.rule)).toEqual(
      expect.arrayContaining(['invocation/policy', 'routing/missing'])
    )
  })

  it('requires eight prompts of each kind, both splits and a Korean prompt per skill', async () => {
    const root = await createFixture()
    const file = path.join(root, 'config', 'skill-trigger-evals', 'aster-figures.json')
    const fixture = JSON.parse(await readFile(file, 'utf8'))
    fixture.shouldTrigger = fixture.shouldTrigger.slice(0, 5)
    fixture.nearMiss = fixture.nearMiss.map((entry) => ({ ...entry, split: 'train' }))
    fixture.nearMiss.forEach((entry) => {
      entry.prompt = entry.prompt.replace(/[ㄱ-힝]/gu, 'x')
    })
    await writeFile(file, JSON.stringify(fixture))
    await rm(path.join(root, 'config', 'skill-trigger-evals', 'aster-writing.json'))
    const messages = (await lintSkillGuides(root)).findings
      .filter((finding) => finding.rule.startsWith('evals/'))
      .map((finding) => finding.message)
    expect(messages.some((message) => message.includes('shouldTrigger has 5'))).toBe(true)
    expect(messages.some((message) => message.includes('nearMiss has no validation'))).toBe(true)
    expect(messages.some((message) => message.includes('aster-writing has no fixture'))).toBe(true)
  })
})
