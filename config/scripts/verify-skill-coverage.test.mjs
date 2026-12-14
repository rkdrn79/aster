import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildManifest,
  checkManifest,
  codeSpans,
  readManifests,
  sectionOf,
  splitBlocks
} from './verify-skill-coverage.mjs'

const projectDir = path.resolve(import.meta.dirname, '..', '..')
const directories = []

async function fixtureRoot(files) {
  const root = await mkdtemp(path.join(tmpdir(), 'aster-skill-coverage-'))
  directories.push(root)
  const skill = path.join(root, 'src', 'research-harness', 'skills', 'aster-demo')
  await mkdir(path.join(skill, 'references'), { recursive: true })
  for (const [name, text] of Object.entries(files)) {
    await writeFile(path.join(skill, name), text)
  }
  return root
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

const OLD = [
  '## Intro',
  'text',
  '',
  '## Figures',
  '',
  'Draw it with `fig.box({ id })` and run `figures check`.',
  '',
  '```bash',
  'figures new --name X',
  '```',
  '',
  '## Writing',
  'other'
].join('\n')

describe('skill coverage', () => {
  it('takes one section and splits it into blocks, keeping fences whole', () => {
    const blocks = splitBlocks(sectionOf(OLD, 'Figures'))
    expect(blocks).toHaveLength(3)
    expect(blocks[2]).toContain('figures new --name X')
    expect(codeSpans(blocks[1])).toEqual(['fig.box({ id })', 'figures check'])
    expect(() => sectionOf(OLD, 'Nope')).toThrow('No "## Nope" section')
  })

  it('maps each block to the files that hold it, and passes while they do', async () => {
    const root = await fixtureRoot({
      'SKILL.md': '# Demo\n\nRun `figures check` after every edit.\n',
      'references/box.md':
        '# Box\n\nDraw it with `fig.box({ id })` and run it.\n```bash\nfigures new --name X\n```\n'
    })
    const manifest = await buildManifest({
      repoRoot: root,
      skill: 'aster-demo',
      source: 'old',
      oldText: OLD,
      heading: 'Figures'
    })
    expect(manifest.blocks.at(-1).homes).toEqual(['references/box.md'])
    // A heading holds no phrases, so a person names its home; the paragraph is held by two files.
    manifest.blocks[0].homes = ['SKILL.md']
    manifest.blocks[1].homes = ['references/box.md', 'SKILL.md']
    expect(await checkManifest(root, manifest)).toEqual([])
  })

  it('reports a span that left its home and a home that is gone', async () => {
    const root = await fixtureRoot({
      'SKILL.md': '# Demo\n',
      'references/box.md': '# Box\n\nDraw it.\n'
    })
    const manifest = {
      skill: 'aster-demo',
      blocks: [
        { lead: 'Draw it', homes: ['references/box.md'], spans: ['fig.box({ id })'] },
        { lead: 'Gone', homes: ['references/gone.md'], spans: [] },
        { lead: 'Unhomed', homes: [], spans: [] }
      ]
    }
    const findings = await checkManifest(root, manifest)
    expect(findings).toHaveLength(3)
    expect(findings[0]).toContain('`fig.box({ id })` is not in references/box.md')
    expect(findings[1]).toContain('references/gone.md is gone')
  })

  it('holds for the manifests committed with the repo', async () => {
    for (const manifest of await readManifests(projectDir)) {
      expect(await checkManifest(projectDir, manifest), manifest.skill).toEqual([])
    }
  })
})
