import { execFile } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { composeFullMarkdown } from '../../src/cli/bundled-guide-full-markdown'
import { BUNDLED_SKILL_GUIDES } from '../../src/cli/bundled-skill-guides'
import { referenceBody } from './research-skill-projections.mjs'
import {
  CANONICAL_GUIDE_NAMES,
  GUIDE_ALIASES,
  RESEARCH_GUIDE_SOURCES,
  RETIRED_SKILL_NAMES,
  STUB_TOPICS,
  assertAliasContract,
  buildAgentRoots,
  buildArtifacts,
  composeStubProjection,
  frontmatterBlock,
  guideReferenceRoot,
  guideSourcePath,
  normalizeMarkdown,
  parseFrontmatter,
  readSharedStubBlocks,
  toPosixRelativePath,
  verifyArtifacts,
  writeArtifacts
} from './generate-bundled-skill-guides.mjs'
import { SHARED_STUB_SOURCE, renderSharedStubBody } from './skill-stub-composition.mjs'

const projectDir = path.resolve(import.meta.dirname, '..', '..')
const temporaryDirectories = []
const execFileAsync = promisify(execFile)
// Why: the app guides pin their reference lists by name, so a reference that drifts from the
// guide's folder fails here. The research skills keep dozens of references each and are listed from
// their folders; their route tables are pinned in-and-out by the routing and coverage checks.
const APP_GUIDE_REFERENCES = {
  'aster-orchestration': [
    'coordinator-loop.md',
    'legacy-contract-migration.md',
    'low-level-topology.md',
    'messaging-and-gates.md',
    'placement-and-remote.md',
    'recovery-and-cleanup.md',
    'worker-contract.md'
  ],
  'aster-cli': ['automations.md', 'browser.md', 'publishing.md'],
  'aster-per-workspace-env': [
    'docker-ssh.md',
    'failure-modes.md',
    'provider-vercel.md',
    'ssh-host.md',
    'windows-scripts.md'
  ]
}
function referenceFileNames(name) {
  try {
    return readdirSync(guideReferenceRoot(projectDir, name))
      .filter((file) => file.endsWith('.md'))
      .sort()
  } catch {
    return []
  }
}
const RESEARCH_SKILL_REFERENCES = Object.fromEntries(
  Object.keys(RESEARCH_GUIDE_SOURCES)
    .map((name) => [name, referenceFileNames(name)])
    .filter(([, references]) => references.length > 0)
)
const GUIDE_REFERENCES = { ...APP_GUIDE_REFERENCES, ...RESEARCH_SKILL_REFERENCES }
const GUIDE_REFERENCE_PATHS = Object.entries(GUIDE_REFERENCES).flatMap(([guide, references]) =>
  references.map((reference) => [guide, reference])
)

async function createFixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'orca-bundled-skill-guides-'))
  temporaryDirectories.push(root)
  await Promise.all([
    cp(path.join(projectDir, 'skill-guides'), path.join(root, 'skill-guides'), {
      recursive: true
    }),
    cp(path.join(projectDir, 'skill-stubs'), path.join(root, 'skill-stubs'), {
      recursive: true
    }),
    cp(path.join(projectDir, 'skills'), path.join(root, 'skills'), { recursive: true }),
    cp(
      path.join(projectDir, 'src', 'research-harness'),
      path.join(root, 'src', 'research-harness'),
      {
        recursive: true
      }
    ),
    mkdir(path.join(root, 'src', 'cli'), { recursive: true })
  ])
  return root
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true }))
  )
})

describe('bundled skill guide generator', () => {
  it('projects stub topics as hybrid discovery stubs that reuse the guide frontmatter', async () => {
    expect(STUB_TOPICS.length).toBeGreaterThan(0)
    const sharedBlocks = await readSharedStubBlocks(projectDir)
    for (const name of STUB_TOPICS) {
      const source = await readFile(path.join(projectDir, 'skill-guides', `${name}.md`), 'utf8')
      const projection = await readFile(path.join(projectDir, 'skills', name, 'SKILL.md'), 'utf8')
      const stubBody = await readFile(path.join(projectDir, 'skill-stubs', `${name}.md`), 'utf8')

      // The routing frontmatter is the unchanged discovery surface.
      expect(projection.startsWith(frontmatterBlock(source, `${name}.md`))).toBe(true)
      // Shared CLI resolution can be longer than a short topic's full guide.
      expect(projection).not.toEqual(source)
      expect(projection).toEqual(
        composeStubProjection(source, stubBody, `skill-stubs/${name}.md`, { sharedBlocks })
      )
      expect(projection).toContain(`skills get ${name}`)
    }
  })

  it.skipIf(process.platform === 'win32')(
    'resolves the documented cleanup path from custom, XDG, and home settings',
    async () => {
      const source = await readFile(
        path.join(projectDir, 'skill-guides', 'aster-per-workspace-env.md'),
        'utf8'
      )
      const assignments = [...source.matchAll(/`(user_data_path=[^`\r\n]+)`/gu)].map(
        (match) => match[1]
      )
      expect(assignments).toHaveLength(1)
      const script = `${assignments[0]}\nprintf '%s' "$user_data_path"`
      const root = await mkdtemp(path.join(tmpdir(), 'orca-guide-cleanup-precedence-'))
      temporaryDirectories.push(root)
      const home = path.join(root, 'isolated home')
      const xdg = path.join(root, 'xdg config')
      const custom = path.join(root, 'custom runtime data')
      const homeDefault = path.join(home, '.config', 'Aster')
      const xdgDefault = path.join(xdg, 'Aster')
      const cases = [
        [{}, homeDefault],
        [{ XDG_CONFIG_HOME: xdg }, xdgDefault],
        [{ ORCA_USER_DATA_PATH: custom, XDG_CONFIG_HOME: xdg }, custom],
        [{ ORCA_USER_DATA_PATH: '', XDG_CONFIG_HOME: xdg }, xdgDefault],
        [{ XDG_CONFIG_HOME: '' }, homeDefault],
        [{ ORCA_USER_DATA_PATH: '', XDG_CONFIG_HOME: '' }, homeDefault]
      ]

      for (const [environment, expected] of cases) {
        const { stdout, stderr } = await execFileAsync(
          'bash',
          ['--noprofile', '--norc', '-u', '-c', script],
          {
            env: { HOME: home, ORCA_BACKGROUND_LAUNCH: '1', ...environment }
          }
        )
        expect(stdout).toBe(expected)
        expect(stderr).toBe('')
      }
    }
  )

  it.skipIf(process.platform === 'win32')(
    'keeps Vercel sandbox names valid while preserving the instance suffix',
    async () => {
      const source = await readFile(
        path.join(
          projectDir,
          'skill-guides',
          'aster-per-workspace-env',
          'references',
          'provider-vercel.md'
        ),
        'utf8'
      )
      const startMarker = 'recipe_id="${ORCA_RECIPE_ID:-vercel-sandbox}"'
      const endMarker = 'name="aster-${recipe_id:0:max_recipe_id_length}-${instance_id}"'
      const start = source.indexOf(startMarker)
      const endStart = source.indexOf(endMarker, start)
      expect(start).toBeGreaterThanOrEqual(0)
      expect(endStart).toBeGreaterThan(start)
      const script = `${source.slice(start, endStart + endMarker.length)}\nprintf '%s' "$name"`
      const renderName = async (recipeId, instanceId) =>
        (
          await execFileAsync('bash', ['-u', '-c', script], {
            env: { ...process.env, ORCA_RECIPE_ID: recipeId, ORCA_VM_INSTANCE_ID: instanceId }
          })
        ).stdout

      const instanceId = 'orca-123e4567-e89b-12d3-a456-426614174000'
      const dotted = await renderName('provider.cloud_sandbox', instanceId)
      const maximum = await renderName(`a${'.'.repeat(63)}`, instanceId)
      const longInstanceId = 'i'.repeat(100)
      const capped = await renderName(
        'provider.cloud_sandbox.with.a.long.recipe.identifier',
        longInstanceId
      )

      expect(dotted).toBe(`aster-provider-cloud_sandbox-${instanceId}`)
      expect(maximum).toMatch(/^[a-zA-Z0-9_-]{1,128}$/u)
      expect(capped).toHaveLength(128)
      expect(capped.endsWith(`-${longInstanceId}`)).toBe(true)
    }
  )

  it('embeds compact guides, version-matched reference packages, and append-only aliases', async () => {
    expect(Object.keys(RESEARCH_GUIDE_SOURCES).sort()).toEqual([
      'aster-analysis',
      'aster-coding',
      'aster-core',
      'aster-debug',
      'aster-experiment-design',
      'aster-figures',
      'aster-literature',
      'aster-rebuttal',
      'aster-research-adopt',
      'aster-research-loop',
      'aster-review',
      'aster-runs',
      'aster-writing'
    ])
    expect(CANONICAL_GUIDE_NAMES).not.toContain('aster-research-track')
    expect(BUNDLED_SKILL_GUIDES.map((guide) => guide.name)).toEqual(
      [...CANONICAL_GUIDE_NAMES].sort((left, right) => left.localeCompare(right, 'en'))
    )

    for (const guide of BUNDLED_SKILL_GUIDES) {
      const source = await readFile(guideSourcePath(projectDir, guide.name), 'utf8')
      const frontmatter = parseFrontmatter(source, `${guide.name}.md`)
      expect(guide.description).toBe(frontmatter.description)
      expect(guide.markdown).toBe(source)
      expect(guide.aliases).toEqual(GUIDE_ALIASES[guide.name])
      const references = GUIDE_REFERENCES[guide.name]
      const fullMarkdown = composeFullMarkdown(guide)
      if (!references) {
        expect(fullMarkdown).toBe(source)
        expect(guide.references).toEqual([])
        continue
      }
      // Why: the per-reference selector serves these verbatim, so an entry that
      // drifts from the file on disk ships a stale reference to every agent.
      expect(guide.references.map((reference) => reference.name)).toEqual(
        references.map((reference) => reference.replace(/\.md$/u, ''))
      )
      for (const reference of guide.references) {
        expect(reference.markdown).toBe(
          referenceBody(
            normalizeMarkdown(
              await readFile(
                path.join(guideReferenceRoot(projectDir, guide.name), `${reference.name}.md`),
                'utf8'
              )
            )
          )
        )
      }
      expect(fullMarkdown).not.toBe(guide.markdown)
      expect(fullMarkdown.length).toBeGreaterThan(guide.markdown.length)
      expect(fullMarkdown.startsWith(source.trimEnd())).toBe(true)
      for (const reference of references) {
        const marker = `<!-- bundled-reference: references/${reference} -->`
        expect(fullMarkdown.split(marker)).toHaveLength(2)
        expect(fullMarkdown).toContain(
          referenceBody(
            normalizeMarkdown(
              await readFile(
                path.join(guideReferenceRoot(projectDir, guide.name), reference),
                'utf8'
              )
            )
          ).trimEnd()
        )
      }
    }
  })

  it('builds deterministic artifacts and verifies the checked-in outputs', async () => {
    const first = await buildArtifacts(projectDir)
    const second = await buildArtifacts(projectDir)

    expect(second).toEqual(first)
    await expect(verifyArtifacts(first, projectDir)).resolves.toBeUndefined()
  })

  it.each([false, true])(
    'generates platform-identical output from CRLF guide sources (existing CRLF: %s)',
    async (alreadyCrlf) => {
      const expected = await buildArtifacts(projectDir)
      const root = await createFixture()
      if (alreadyCrlf) {
        for (const [guide, reference] of GUIDE_REFERENCE_PATHS) {
          const file = path.join(guideReferenceRoot(root, guide), reference)
          const source = normalizeMarkdown(await readFile(file, 'utf8'))
          await writeFile(file, source.replaceAll('\n', '\r\n'))
        }
      }
      for (const name of CANONICAL_GUIDE_NAMES) {
        const sourcePath = guideSourcePath(root, name)
        const source = await readFile(sourcePath, 'utf8')
        await writeFile(sourcePath, normalizeMarkdown(source).replaceAll('\n', '\r\n'))
      }
      for (const name of STUB_TOPICS) {
        const stubPath = path.join(root, 'skill-stubs', `${name}.md`)
        const stubSource = await readFile(stubPath, 'utf8')
        await writeFile(stubPath, normalizeMarkdown(stubSource).replaceAll('\n', '\r\n'))
      }
      const sharedStubPath = path.join(root, ...SHARED_STUB_SOURCE.split('/'))
      const sharedStubSource = await readFile(sharedStubPath, 'utf8')
      await writeFile(sharedStubPath, normalizeMarkdown(sharedStubSource).replaceAll('\n', '\r\n'))
      for (const [guide, reference] of GUIDE_REFERENCE_PATHS) {
        const referencePath = path.join(guideReferenceRoot(root, guide), reference)
        const source = await readFile(referencePath, 'utf8')
        await writeFile(referencePath, normalizeMarkdown(source).replaceAll('\n', '\r\n'))
      }

      const actual = await buildArtifacts(root)
      expect(actual.map((artifact) => artifact.content)).toEqual(
        expected.map((artifact) => artifact.content)
      )
    }
  )

  it('pins guide sources, projections, and embedded output to LF in Git', async () => {
    const attributes = await readFile(path.join(projectDir, '.gitattributes'), 'utf8')
    expect(normalizeMarkdown(attributes)).toContain('/skill-guides/*.md text eol=lf\n')
    expect(normalizeMarkdown(attributes)).toContain('/skill-stubs/*.md text eol=lf\n')
    expect(normalizeMarkdown(attributes)).toContain('/skill-stubs/_shared/*.md text eol=lf\n')
    expect(normalizeMarkdown(attributes)).toContain('/skills/*/SKILL.md text eol=lf\n')
    expect(normalizeMarkdown(attributes)).toContain(
      '/src/cli/bundled-skill-guides.ts text eol=lf\n'
    )
  })

  it('ships each research skill as a whole package with its references and Codex policy', async () => {
    for (const name of Object.keys(RESEARCH_GUIDE_SOURCES)) {
      const packageRoot = path.join(projectDir, 'skills', name)
      const guide = BUNDLED_SKILL_GUIDES.find((candidate) => candidate.name === name)
      expect(await readFile(path.join(packageRoot, 'SKILL.md'), 'utf8')).toBe(guide.markdown)
      const shipped = await readdir(path.join(packageRoot, 'references')).catch(() => [])
      expect(shipped.sort()).toEqual(guide.references.map((reference) => `${reference.name}.md`))
      const policy = await readFile(path.join(packageRoot, 'agents', 'openai.yaml'), 'utf8')
      const userInvoked = ['aster-research-adopt', 'aster-research-loop'].includes(name)
      expect(policy).toContain(`allow_implicit_invocation: ${!userInvoked}`)
      expect(guide.markdown.includes('disable-model-invocation: true')).toBe(userInvoked)
    }
  })

  it('retires the old track skill: no package, no guide, and a stale copy is reported', async () => {
    expect(RETIRED_SKILL_NAMES).toEqual([
      'aster-gpu',
      'aster-research-start',
      'aster-research-track',
      'aster-research-verify'
    ])
    expect(BUNDLED_SKILL_GUIDES.map((guide) => guide.name)).not.toContain('aster-research-track')
    await expect(readdir(path.join(projectDir, 'skills', 'aster-research-track'))).rejects.toThrow()
    const cliSource = await readFile(
      path.join(projectDir, 'src', 'cli', 'handlers', 'retired-skill-cleanup.ts'),
      'utf8'
    )
    const cliNames = /RETIRED_SKILL_NAMES[^=]*=\s*\[([^\]]*)\]/u.exec(cliSource)?.[1]
    expect(cliNames?.match(/'([^']+)'/gu)?.map((name) => name.slice(1, -1))).toEqual(
      RETIRED_SKILL_NAMES
    )

    const root = await createFixture()
    const artifacts = await buildArtifacts(root)
    await writeArtifacts(artifacts, root)
    await mkdir(path.join(root, 'skills', 'aster-research-track'), { recursive: true })
    await writeFile(path.join(root, 'skills', 'aster-research-track', 'SKILL.md'), 'old\n')
    await expect(verifyArtifacts(artifacts, root)).rejects.toThrow('skills/aster-research-track')
    await writeArtifacts(artifacts, root)
    await expect(verifyArtifacts(artifacts, root)).resolves.toBeUndefined()
  })

  it('reports and removes a shipped reference the source no longer has', async () => {
    const root = await createFixture()
    const artifacts = await buildArtifacts(root)
    await writeArtifacts(artifacts, root)
    const stray = path.join(root, 'skills', 'aster-figures', 'references', 'dropped.md')
    await writeFile(stray, 'old\n')
    await expect(verifyArtifacts(artifacts, root)).rejects.toThrow(
      'skills/aster-figures/references/dropped.md'
    )
    await writeArtifacts(artifacts, root)
    await expect(readFile(stray, 'utf8')).rejects.toThrow()
  })

  it('emits the same research skills for .agents/skills and .claude/skills', async () => {
    const out = await mkdtemp(path.join(tmpdir(), 'aster-skill-roots-'))
    temporaryDirectories.push(out)
    const artifacts = await buildAgentRoots(out, projectDir)
    await writeArtifacts(artifacts, out)

    for (const name of Object.keys(RESEARCH_GUIDE_SOURCES)) {
      const claude = await readFile(path.join(out, '.claude', 'skills', name, 'SKILL.md'), 'utf8')
      const agents = await readFile(path.join(out, '.agents', 'skills', name, 'SKILL.md'), 'utf8')
      const userInvoked = ['aster-research-adopt', 'aster-research-loop'].includes(name)
      expect(claude.includes('disable-model-invocation: true')).toBe(userInvoked)
      expect(agents).not.toContain('disable-model-invocation')
      expect(agents.split('\n---\n')[1]).toBe(claude.split('\n---\n')[1])
      await expect(
        readFile(path.join(out, '.agents', 'skills', name, 'agents', 'openai.yaml'), 'utf8')
      ).resolves.toContain('allow_implicit_invocation')
      await expect(
        readFile(path.join(out, '.claude', 'skills', name, 'agents', 'openai.yaml'), 'utf8')
      ).rejects.toThrow()
    }
    const rootReferences = async (root) =>
      (await readdir(path.join(out, root, 'skills', 'aster-figures', 'references'))).sort()
    expect(await rootReferences('.agents')).toEqual(await rootReferences('.claude'))
  })

  it('emits a routing table that names real skills, references and a hint for each', async () => {
    const routing = JSON.parse(
      await readFile(path.join(projectDir, 'resources', 'skills', 'routing.json'), 'utf8')
    )
    expect(routing.length).toBeGreaterThan(10)
    for (const entry of routing) {
      const guide = BUNDLED_SKILL_GUIDES.find((candidate) => candidate.name === entry.skill)
      expect(guide, entry.skill).toBeDefined()
      expect(['aster-research-adopt', 'aster-research-loop']).not.toContain(entry.skill)
      if (entry.reference) {
        expect(guide.references.map((reference) => reference.name)).toContain(entry.reference)
      }
      expect(entry.hint).toContain(entry.skill)
      expect(entry.hint).not.toContain('\n')
      expect(Object.keys(entry.triggers).length).toBeGreaterThan(0)
      for (const pattern of entry.triggers.commands ?? []) {
        expect(() => new RegExp(pattern)).not.toThrow()
      }
    }
    const kinds = new Set(routing.flatMap((entry) => Object.keys(entry.triggers)))
    // Skill-level entries come from routing.yaml; kinds and Korean phrases come from reference frontmatter.
    expect([...kinds].sort()).toEqual(['commands', 'kinds', 'ko', 'paths', 'prompt'])
    const koreanPhrase = routing.some((entry) =>
      [...(entry.triggers.prompt ?? []), ...(entry.triggers.ko ?? [])].some((keyword) =>
        /[\u3131-\uD79D]/u.test(keyword)
      )
    )
    expect(koreanPhrase).toBe(true)
  })

  it('routes reference frontmatter (kinds and Korean included) and strips it from every copy', async () => {
    const root = await createFixture()
    const reference = path.join(
      root,
      'src',
      'research-harness',
      'skills',
      'aster-figures',
      'references',
      'data-figures.md'
    )
    const body = await readFile(reference, 'utf8')
    await writeFile(
      reference,
      `---\nsummary: Data figures from Runs.\nwhen: plotting results\ntriggers:\n  commands: ['figures\\s+plot\\s+new']\n  kinds: [Curves, runs]\n  prompt: [Loss Curve]\n  ko: [학습 곡선]\n---\n\n${body}`
    )
    const artifacts = await buildArtifacts(root)
    const routing = JSON.parse(
      artifacts.find((artifact) => artifact.path.endsWith('routing.json')).content
    )
    const entry = routing.find(
      (candidate) => candidate.skill === 'aster-figures' && candidate.reference === 'data-figures'
    )
    expect(entry.summary).toBe('Data figures from Runs.')
    expect(entry.when).toBe('plotting results')
    expect(entry.triggers.kinds).toEqual(['curves', 'runs'])
    expect(entry.triggers.ko).toEqual(['학습 곡선'])
    expect(entry.triggers.prompt).toContain('loss curve')
    const shipped = artifacts.find((artifact) =>
      artifact.path.endsWith(path.join('skills', 'aster-figures', 'references', 'data-figures.md'))
    )
    expect(shipped.content).toBe(body)
    const embedded = artifacts.find((artifact) => artifact.path.endsWith('bundled-skill-guides.ts'))
    expect(embedded.content).not.toContain('summary: Data figures from Runs.')
    await writeFile(reference, `---\nsummary: x\nwhen: y\ntriggers:\n  colour: [z]\n---\n${body}`)
    await expect(buildArtifacts(root)).rejects.toThrow('unknown trigger kinds colour')
  })

  it('rejects a routing entry that targets an unknown reference or a user-invoked skill', async () => {
    const root = await createFixture()
    const routingPath = path.join(root, 'src', 'research-harness', 'skills', 'routing.yaml')
    const original = await readFile(routingPath, 'utf8')
    await writeFile(
      routingPath,
      `${original}- skill: aster-figures\n  reference: nope\n  hint: 'Draw with aster-figures.'\n  triggers:\n    prompt:\n      - nope\n`
    )
    await expect(buildArtifacts(root)).rejects.toThrow('has no reference "nope"')
    await writeFile(
      routingPath,
      original.replace('- skill: aster-review', '- skill: aster-research-loop')
    )
    await expect(buildArtifacts(root)).rejects.toThrow('user-invoked')
  })

  it('rejects a legacy section whose new home does not exist', async () => {
    const root = await createFixture()
    const legacyPath = path.join(root, 'src', 'research-harness', 'skills', 'legacy-topics.yaml')
    const original = await readFile(legacyPath, 'utf8')
    await writeFile(legacyPath, original.replace('reference: data-figures', 'reference: gone'))
    await expect(buildArtifacts(root)).rejects.toThrow('has no reference "gone"')
  })

  it('reports stale outputs and write mode repairs all projections', async () => {
    const root = await createFixture()
    const artifacts = await buildArtifacts(root)

    await expect(verifyArtifacts(artifacts, root)).rejects.toThrow(
      'src/cli/bundled-skill-guides.ts'
    )
    await writeArtifacts(artifacts)
    await expect(verifyArtifacts(artifacts, root)).resolves.toBeUndefined()

    await writeFile(path.join(root, 'skills', 'aster-computer-use', 'SKILL.md'), 'stale\n')
    await expect(verifyArtifacts(artifacts, root)).rejects.toThrow(
      'skills/aster-computer-use/SKILL.md'
    )
  })

  // Why: the stale-artifact assertions above only hit the Windows separator when the host is
  // Windows; injecting path.win32 makes the Linux/macOS shards catch the regression too.
  it('formats contributor-facing paths with forward slashes on every platform', () => {
    expect(
      toPosixRelativePath('C:\\repo', 'C:\\repo\\src\\cli\\bundled-skill-guides.ts', path.win32)
    ).toBe('src/cli/bundled-skill-guides.ts')
    expect(
      toPosixRelativePath('C:\\repo', 'C:\\repo\\skills\\aster-computer-use\\SKILL.md', path.win32)
    ).toBe('skills/aster-computer-use/SKILL.md')
    expect(
      toPosixRelativePath('/repo', '/repo/skills/aster-computer-use/SKILL.md', path.posix)
    ).toBe('skills/aster-computer-use/SKILL.md')
  })

  it('rejects mismatched source names and ambiguous aliases', async () => {
    const root = await createFixture()
    await writeFile(
      path.join(root, 'skill-guides', 'aster-computer-use.md'),
      '---\nname: wrong\ndescription: present\n---\n'
    )
    await expect(buildArtifacts(root)).rejects.toThrow('declares mismatched name wrong')

    expect(() =>
      assertAliasContract([
        { name: 'first', aliases: ['legacy'] },
        { name: 'second', aliases: ['legacy'] }
      ])
    ).toThrow('assigned more than once')
    expect(() =>
      assertAliasContract([
        { name: 'first', aliases: ['second'] },
        { name: 'second', aliases: [] }
      ])
    ).toThrow('collides with canonical name')
  })

  // G2: the resolver ladder is single-authored. Without this, a stub can re-inline it and
  // drift again exactly as the guide copies already did (#7904 lost `/usr/bin/orca`).
  it('projects one shared resolver fragment byte-for-byte into every stub', async () => {
    const blocks = await readSharedStubBlocks(projectDir)

    expect([...blocks.keys()]).toEqual(['resolver', 'no-guessing'])
    for (const name of STUB_TOPICS) {
      const projection = await readFile(path.join(projectDir, 'skills', name, 'SKILL.md'), 'utf8')
      for (const [id, block] of blocks) {
        expect(projection.split(block.text), `${name}/${id}`).toHaveLength(2)
      }
    }
  })

  it('fails loudly on an unknown, missing, duplicated, or re-inlined shared block', async () => {
    const blocks = await readSharedStubBlocks(projectDir)
    const markers = [...blocks.keys()].map((id) => `<!-- shared: ${id} -->`).join('\n\n')
    const render = (body) => renderSharedStubBody(body, { blocks, sourcePath: 'skill-stubs/x.md' })

    expect(() => render(markers)).not.toThrow()
    expect(() => render(`${markers}\n\n<!-- shared: nope -->`)).toThrow('Unknown shared stub block')
    expect(() => render(markers.replace('<!-- shared: resolver -->\n\n', ''))).toThrow(
      'must insert <!-- shared: resolver --> exactly once; found 0'
    )
    expect(() => render(`${markers}\n\n<!-- shared: resolver -->`)).toThrow('found 2')
    expect(() => render(`${markers}\n\n${blocks.get('resolver').text}`)).toThrow(
      're-inlines shared block "resolver"'
    )
  })

  it('rejects non-Markdown and empty bundled references', async () => {
    const root = await createFixture()
    const referenceRoot = path.join(root, 'skill-guides', 'aster-cli', 'references')

    await writeFile(path.join(referenceRoot, 'notes.txt'), 'not a reference\n')
    await expect(buildArtifacts(root)).rejects.toThrow('Guide references must be Markdown files')
    await rm(path.join(referenceRoot, 'notes.txt'))
    await writeFile(path.join(referenceRoot, 'empty.md'), '\n')
    await expect(buildArtifacts(root)).rejects.toThrow('Guide reference is empty')
  })
})
