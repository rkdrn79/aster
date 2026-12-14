import { constants, existsSync, readFileSync, readdirSync } from 'node:fs'
import { access, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { parse } from 'yaml'
import {
  ROUTING_OUTPUT,
  SKILLS_SOURCE_DIRECTORY,
  buildAgentRootArtifacts,
  buildLegacyTopics,
  buildOpenAiYaml,
  buildRoutingJson,
  isUserInvoked,
  referenceBody,
  withoutClaudeOnlyFrontmatter
} from './research-skill-projections.mjs'
import {
  SHARED_STUB_SOURCE,
  parseSharedStubBlocks,
  renderSharedStubBody
} from './skill-stub-composition.mjs'

const SCRIPT_DIR = import.meta.dirname
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..')

// Why a fixed list: these app guides live in skill-guides/ and the generator checks that folder
// matches it exactly. Research skills are found on disk (below), so a content change adds a skill
// by adding its folder.
const APP_GUIDE_NAMES = [
  'aster-cli',
  'aster-computer-use',
  'aster-emulator',
  'aster-emulator-android',
  'aster-jira',
  'aster-jira-tickets',
  'aster-linear',
  'aster-linear-tickets',
  'aster-orchestration',
  'aster-per-workspace-env'
]

// Why: these four predate the src/research-harness/skills/<name>/ layout and keep their old homes.
const LEGACY_RESEARCH_GUIDE_SOURCES = {
  'aster-research-adopt': 'src/research-harness/SKILL.md',
  'aster-research-loop': 'src/research-harness/loop/SKILL.md',
  'aster-research-start': 'src/research-harness/start/SKILL.md',
  'aster-research-verify': 'src/research-harness/verify/SKILL.md'
}

/** Every `src/research-harness/skills/<name>/SKILL.md`; read once when the module loads. */
function discoverResearchGuideSources(repoRoot) {
  const root = path.join(repoRoot, ...SKILLS_SOURCE_DIRECTORY.split('/'))
  let entries = []
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return {}
  }
  return Object.fromEntries(
    entries
      .filter((entry) => entry.isDirectory() && existsSync(path.join(root, entry.name, 'SKILL.md')))
      .map((entry) => [entry.name, `${SKILLS_SOURCE_DIRECTORY}/${entry.name}/SKILL.md`])
  )
}

// Why: the split skills keep `references/` beside their SKILL.md and install with it; the four
// older research skills are single files. A retired one leaves once its source file is gone.
const RESEARCH_GUIDE_SOURCES = Object.fromEntries(
  Object.entries({
    ...discoverResearchGuideSources(REPO_ROOT),
    ...Object.fromEntries(
      Object.entries(LEGACY_RESEARCH_GUIDE_SOURCES).filter(([, source]) =>
        existsSync(path.join(REPO_ROOT, ...source.split('/')))
      )
    )
  }).sort(([left], [right]) => left.localeCompare(right, 'en'))
)

const CANONICAL_GUIDE_NAMES = [...APP_GUIDE_NAMES, ...Object.keys(RESEARCH_GUIDE_SOURCES)]

// Why: a retired package must not linger in skills/, or the manifest and `skills install --all` keep
// shipping it. Every legacy topic is retired too, so retiring a skill is: delete its source, add its
// legacy topic.
function legacyTopicNames(repoRoot) {
  try {
    const topics = parse(
      readFileSync(
        path.join(repoRoot, 'src', 'research-harness', 'skills', 'legacy-topics.yaml'),
        'utf8'
      )
    )
    return Array.isArray(topics)
      ? topics.map((topic) => topic?.name).filter((name) => typeof name === 'string')
      : []
  } catch {
    return []
  }
}

const RETIRED_SKILL_NAMES = [
  ...new Set(['aster-research-track', ...legacyTopicNames(REPO_ROOT)])
].sort((left, right) => left.localeCompare(right, 'en'))

function guideSourcePath(repoRoot, name) {
  const source = RESEARCH_GUIDE_SOURCES[name] ?? `skill-guides/${name}.md`
  return path.join(repoRoot, ...source.split('/'))
}

function guideReferenceRoot(repoRoot, name) {
  return RESEARCH_GUIDE_SOURCES[name]
    ? path.join(path.dirname(guideSourcePath(repoRoot, name)), 'references')
    : path.join(repoRoot, 'skill-guides', name, 'references')
}

// Why: old discovery stubs can outlive a rename indefinitely, so aliases are
// a compatibility ledger: add entries for renames, but never remove them. They only
// resolve `skills get`/`--skill` lookups to the canonical name; installs always use it,
// so an alias never writes a package under an upstream product's skill name.
const GUIDE_ALIASES = {
  ...Object.fromEntries(Object.keys(RESEARCH_GUIDE_SOURCES).map((name) => [name, []])),
  'aster-cli': ['orca-cli'],
  'aster-computer-use': ['computer-use'],
  'aster-emulator': ['orca-emulator'],
  'aster-emulator-android': ['orca-emulator-android'],
  'aster-jira': ['orca-jira'],
  'aster-jira-tickets': ['jira-tickets'],
  'aster-linear': ['orca-linear'],
  'aster-linear-tickets': ['linear-tickets'],
  'aster-orchestration': ['orchestration'],
  'aster-per-workspace-env': ['orca-per-workspace-env'],
  // Why: `aster-gpu` merged into `aster-runs`; its older `orca-gpu` name keeps resolving.
  'aster-runs': ['orca-gpu']
}

// Why: a stubbed topic ships a hybrid discovery stub as its installable projection while
// `<cli> skills get <topic>` still serves the full version-matched guide from the binary.
// Migrating a topic here is effectively one-way — earlier fat installs rely on the stub
// landing to converge — so entries are added as skills convert, never removed. The stub
// body lives in skill-stubs/<topic>.md; the projection reuses the guide's own frontmatter.
const STUB_TOPICS = [
  'aster-cli',
  'aster-computer-use',
  'aster-emulator',
  'aster-emulator-android',
  'aster-jira',
  'aster-jira-tickets',
  'aster-linear',
  'aster-linear-tickets',
  'aster-orchestration',
  'aster-per-workspace-env'
]

function normalizeMarkdown(markdown) {
  return markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

function parseFrontmatter(markdown, sourcePath) {
  const normalized = normalizeMarkdown(markdown)
  const match = /^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/.exec(normalized)
  if (!match) {
    throw new Error(`Guide source has no YAML frontmatter: ${sourcePath}`)
  }
  let values
  try {
    values = parse(match[1])
  } catch (error) {
    throw new Error(
      `Guide source has invalid YAML frontmatter: ${sourcePath}: ${error instanceof Error ? error.message : String(error)}`
    )
  }
  if (
    !values ||
    typeof values !== 'object' ||
    typeof values.name !== 'string' ||
    typeof values.description !== 'string'
  ) {
    throw new Error(`Guide source must declare name and description: ${sourcePath}`)
  }
  return {
    name: values.name,
    description: values.description.replace(/\s+/g, ' ').trim()
  }
}

function frontmatterBlock(markdown, sourcePath) {
  const normalized = normalizeMarkdown(markdown)
  const match = /^---[ \t]*\n[\s\S]*?\n---[ \t]*\n/.exec(normalized)
  if (!match) {
    throw new Error(`Guide source has no YAML frontmatter block: ${sourcePath}`)
  }
  return match[0]
}

// Why: the stub's routing frontmatter (name + description) must stay byte-identical to the
// guide's — it is the unchanged discovery surface — so we reuse the guide's own block and
// replace only the body. The body is the per-topic stub with its shared markers expanded,
// normalized to LF with exactly one trailing newline.
function composeStubProjection(guideMarkdown, stubBody, sourcePath, { sharedBlocks }) {
  const block = frontmatterBlock(guideMarkdown, sourcePath)
  const composed = renderSharedStubBody(normalizeMarkdown(stubBody), {
    blocks: sharedBlocks,
    sourcePath
  })
  const body = composed.replace(/^\n+/, '').replace(/\n*$/, '\n')
  return `${block}\n${body}`
}

async function readSharedStubBlocks(repoRoot) {
  const sourcePath = path.join(repoRoot, ...SHARED_STUB_SOURCE.split('/'))
  let markdown
  try {
    markdown = normalizeMarkdown(await readFile(sourcePath, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`Stub topics require the shared fragment: ${SHARED_STUB_SOURCE}`)
    }
    throw error
  }
  return parseSharedStubBlocks(markdown, SHARED_STUB_SOURCE)
}

function constantName(name) {
  return `${name.replace(/-/g, '_').toUpperCase()}_MARKDOWN`
}

function referenceConstantName(guideName, referenceName) {
  return `${`${guideName}_${referenceName}`.replace(/-/g, '_').toUpperCase()}_REFERENCE_MARKDOWN`
}

function composeFullMarkdown(markdown, references) {
  if (references.length === 0) {
    return markdown
  }
  const packageHeader =
    '\n\n---\n\n# Bundled references\n\n' +
    'These references belong to the version-matched guide above. Read only the documents ' +
    'named by its action gates.\n'
  const documents = references
    .map(
      ({ relativePath, markdown: referenceMarkdown }) =>
        `\n<!-- bundled-reference: ${relativePath} -->\n\n${referenceMarkdown.trimEnd()}\n`
    )
    .join('')
  return `${markdown.trimEnd()}${packageHeader}${documents}`
}

// Why a module of its own: `skills get` reads it only for a retired topic, and the guide table stays one import.
function serializeLegacyTopicsModule(legacyTopics) {
  return `// Generated by config/scripts/generate-bundled-skill-guides.mjs. Do not edit.\n\nexport type LegacyGuideSection = {\n  readonly heading: string\n  readonly guide: string\n  readonly section?: string\n  readonly reference?: string\n}\n\nexport type LegacyGuideTopic = {\n  readonly name: string\n  /** Older names of the retired skill (e.g. \`orca-gpu\` for \`aster-gpu\`). */\n  readonly aliases: readonly string[]\n  readonly summary: string\n  readonly replacedBy: readonly string[]\n  readonly sections: readonly LegacyGuideSection[]\n}\n\n// oxfmt-ignore\nexport const LEGACY_GUIDE_TOPICS = ${JSON.stringify(legacyTopics, null, 2)} as const satisfies readonly LegacyGuideTopic[]\n`
}

function installConstantName(name, agent) {
  return `${name.replace(/-/g, '_').toUpperCase()}_${agent}_INSTALL_MARKDOWN`
}

function serializeEmbeddedModule(guides) {
  const referenceConstants = guides.flatMap((guide) =>
    guide.references.map((reference) => referenceConstantName(guide.name, reference.name))
  )
  // Why: the constant name flattens guide and reference names, so two topics could otherwise
  // produce one identifier and silently serve the wrong reference.
  if (new Set(referenceConstants).size !== referenceConstants.length) {
    throw new Error(`Guide reference constant names collide: ${referenceConstants.join(', ')}`)
  }
  // Why constants per distinct text: the installed copies mostly equal the guide, so they reuse
  // its constant instead of repeating hundreds of kilobytes.
  const installConstant = (guide, agent) => {
    const text = guide.install[agent === 'CLAUDE' ? 'claude' : 'agents']
    if (text === guide.markdown) {
      return constantName(guide.name)
    }
    if (agent === 'AGENTS' && text === guide.install.claude) {
      return installConstant(guide, 'CLAUDE')
    }
    return installConstantName(guide.name, agent)
  }
  const markdownConstants = guides
    .flatMap((guide) => {
      const constants = [
        `// oxfmt-ignore\nconst ${constantName(guide.name)} = ${JSON.stringify(guide.markdown)}`
      ]
      for (const agent of ['CLAUDE', 'AGENTS']) {
        const name = installConstant(guide, agent)
        if (name === installConstantName(guide.name, agent)) {
          const text = guide.install[agent === 'CLAUDE' ? 'claude' : 'agents']
          constants.push(`// oxfmt-ignore\nconst ${name} = ${JSON.stringify(text)}`)
        }
      }
      for (const reference of guide.references) {
        constants.push(
          `// oxfmt-ignore\nconst ${referenceConstantName(guide.name, reference.name)} = ${JSON.stringify(reference.markdown)}`
        )
      }
      return constants
    })
    .join('\n\n')
  const guideEntries = guides
    .map((guide) => {
      const markdownConstant = constantName(guide.name)
      const referenceEntries = guide.references
        .map(
          (reference) =>
            `{ name: ${JSON.stringify(reference.name)}, markdown: ${referenceConstantName(guide.name, reference.name)} }`
        )
        .join(', ')
      return [
        '  {',
        `    name: ${JSON.stringify(guide.name)},`,
        `    description: ${JSON.stringify(guide.description)},`,
        `    markdown: ${markdownConstant},`,
        `    aliases: ${JSON.stringify(guide.aliases)},`,
        `    references: [${referenceEntries}],`,
        `    install: { claude: ${installConstant(guide, 'CLAUDE')}, agents: ${installConstant(guide, 'AGENTS')}, openaiYaml: ${JSON.stringify(guide.install.openaiYaml)}, userInvoked: ${guide.install.userInvoked}, withReferences: ${guide.install.withReferences} }`,
        '  }'
      ].join('\n')
    })
    .join(',\n')

  return `// Generated by config/scripts/generate-bundled-skill-guides.mjs. Do not edit.\n\nexport type BundledSkillGuideReference = {\n  readonly name: string\n  readonly markdown: string\n}\n\n/** What Aster's installer writes for this skill: SKILL.md per agent root, and Codex's policy. */\nexport type BundledSkillGuideInstall = {\n  /** SKILL.md for ~/.claude/skills: the discovery stub for stubbed topics, Claude-only keys kept. */\n  readonly claude: string\n  /** SKILL.md for ~/.agents/skills (Codex, Gemini, Pi): the same without Claude-only keys. */\n  readonly agents: string\n  /** agents/openai.yaml for the ~/.agents copy. */\n  readonly openaiYaml: string\n  /** Claude never lists it; Codex never picks it implicitly. */\n  readonly userInvoked: boolean\n  /** The references install beside SKILL.md (research skills); stubs point at \`skills get\`. */\n  readonly withReferences: boolean\n}\n\n/** \`fullMarkdown\` (guide plus references) is built on demand by src/cli/bundled-guide-full-markdown.ts. */\nexport type BundledSkillGuide = {\n  readonly name: string\n  readonly description: string\n  readonly markdown: string\n  readonly aliases: readonly string[]\n  readonly references: readonly BundledSkillGuideReference[]\n  readonly install: BundledSkillGuideInstall\n}\n\n${markdownConstants}\n\n// oxfmt-ignore\nexport const BUNDLED_SKILL_GUIDES: readonly BundledSkillGuide[] = [\n${guideEntries}\n]\n`
}

async function readGuideReferences(repoRoot, guideName) {
  const referenceRoot = guideReferenceRoot(repoRoot, guideName)
  const referenceDirectory = toPosixRelativePath(repoRoot, referenceRoot)
  let entries
  try {
    entries = await readdir(referenceRoot, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') {
      return []
    }
    throw error
  }
  const unsupported = entries.find((entry) => !entry.isFile() || !entry.name.endsWith('.md'))
  if (unsupported) {
    throw new Error(
      `Guide references must be Markdown files: ${referenceDirectory}/${unsupported.name}`
    )
  }
  return Promise.all(
    entries
      .sort((left, right) => left.name.localeCompare(right.name, 'en'))
      .map(async (entry) => {
        const sourcePath = path.join(referenceRoot, entry.name)
        const markdown = normalizeMarkdown(await readFile(sourcePath, 'utf8'))
        if (!referenceBody(markdown).trim()) {
          throw new Error(`Guide reference is empty: ${toPosixRelativePath(repoRoot, sourcePath)}`)
        }
        // Why both: agents read the body; the routing frontmatter above it is data for the generator.
        return {
          name: entry.name.slice(0, -3),
          relativePath: `references/${entry.name}`,
          markdown: referenceBody(markdown),
          sourceMarkdown: markdown
        }
      })
  )
}

function assertAliasContract(guides) {
  const canonicalNames = new Set(guides.map((guide) => guide.name))
  const seenAliases = new Set()
  for (const guide of guides) {
    for (const alias of guide.aliases) {
      if (canonicalNames.has(alias)) {
        throw new Error(`Guide alias collides with canonical name: ${alias}`)
      }
      if (seenAliases.has(alias)) {
        throw new Error(`Guide alias is assigned more than once: ${alias}`)
      }
      seenAliases.add(alias)
    }
  }
}

async function assertStubSourcesMatchTopics(repoRoot) {
  const stubRoot = path.join(repoRoot, 'skill-stubs')
  let names = []
  try {
    names = (await readdir(stubRoot, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .map((entry) => entry.name.slice(0, -3))
  } catch (error) {
    // Why: a repo state with no stubbed topics yet has no skill-stubs directory at all.
    if (error.code !== 'ENOENT') {
      throw error
    }
  }
  const found = names.sort((left, right) => left.localeCompare(right, 'en'))
  const expected = [...STUB_TOPICS].sort((left, right) => left.localeCompare(right, 'en'))
  if (JSON.stringify(found) !== JSON.stringify(expected)) {
    throw new Error(
      `skill-stubs sources must match STUB_TOPICS.\nExpected: ${expected.join(', ') || '(none)'}\nFound: ${found.join(', ') || '(none)'}`
    )
  }
  for (const name of STUB_TOPICS) {
    if (!CANONICAL_GUIDE_NAMES.includes(name)) {
      throw new Error(`Stub topic is not a canonical guide: ${name}`)
    }
  }
}

// Why: path.relative yields `\` on Windows, but these paths are asserted in tests and pasted into commands.
// split(sep) rather than replaceAll('\\', '/') so a POSIX filename containing a backslash survives intact.
function toPosixRelativePath(repoRoot, filePath, pathModule = path) {
  return pathModule.relative(repoRoot, filePath).split(pathModule.sep).join('/')
}

async function buildArtifacts(repoRoot = REPO_ROOT) {
  const guideRoot = path.join(repoRoot, 'skill-guides')
  const sourceFiles = (await readdir(guideRoot, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name.slice(0, -3))
    .sort((left, right) => left.localeCompare(right, 'en'))
  const expectedNames = [...CANONICAL_GUIDE_NAMES].sort((left, right) =>
    left.localeCompare(right, 'en')
  )
  const expectedGuideFiles = expectedNames.filter((name) => !RESEARCH_GUIDE_SOURCES[name])
  if (JSON.stringify(sourceFiles) !== JSON.stringify(expectedGuideFiles)) {
    throw new Error(
      `Guide sources must match the canonical topic list.\nExpected: ${expectedGuideFiles.join(', ')}\nFound: ${sourceFiles.join(', ')}`
    )
  }
  await assertStubSourcesMatchTopics(repoRoot)

  const stubTopics = new Set(STUB_TOPICS)
  const sharedBlocks = stubTopics.size > 0 ? await readSharedStubBlocks(repoRoot) : new Map()
  const guides = []
  const projections = []
  for (const name of expectedNames) {
    const sourcePath = guideSourcePath(repoRoot, name)
    // Why: Git may render text with native EOLs despite repository policy; the
    // embedded guide and generated projection must have one platform-neutral identity.
    const markdown = normalizeMarkdown(await readFile(sourcePath, 'utf8'))
    const frontmatter = parseFrontmatter(markdown, toPosixRelativePath(repoRoot, sourcePath))
    if (frontmatter.name !== name) {
      throw new Error(`Guide source ${name}.md declares mismatched name ${frontmatter.name}`)
    }
    const aliases = GUIDE_ALIASES[name]
    const references = await readGuideReferences(repoRoot, name)
    // Why: the embedded table always carries the full guide (served by `skills get`);
    // only the installable projection thins to a stub once a topic is in STUB_TOPICS.
    const stubPath = path.join(repoRoot, 'skill-stubs', `${name}.md`)
    const content = stubTopics.has(name)
      ? composeStubProjection(
          markdown,
          await readFile(stubPath, 'utf8'),
          `skill-stubs/${name}.md`,
          { sharedBlocks }
        )
      : markdown
    // Why: the embedded table always carries the full guide (served by `skills get`);
    // only the installable projection thins to a stub once a topic is in STUB_TOPICS.
    guides.push({
      name,
      description: frontmatter.description,
      markdown,
      fullMarkdown: composeFullMarkdown(markdown, references),
      aliases,
      // Why: `skills get --reference` serves one of these alone, so it keeps the
      // per-file identity that fullMarkdown's concatenation erases.
      references: references.map((reference) => ({
        name: reference.name,
        markdown: reference.markdown,
        sourceMarkdown: reference.sourceMarkdown
      })),
      // Why: Aster's own installer writes these into ~/.claude/skills and ~/.agents/skills on
      // every host, so the per-agent copies ship inside the CLI and the app like the guide.
      install: {
        claude: content,
        agents: withoutClaudeOnlyFrontmatter(content),
        openaiYaml: buildOpenAiYaml(markdown),
        userInvoked: isUserInvoked(markdown),
        withReferences: Boolean(RESEARCH_GUIDE_SOURCES[name])
      }
    })
    const packageRoot = path.join(repoRoot, 'skills', name)
    projections.push({ path: path.join(packageRoot, 'SKILL.md'), content })
    projections.push({
      path: path.join(packageRoot, 'agents', 'openai.yaml'),
      content: buildOpenAiYaml(markdown)
    })
    if (RESEARCH_GUIDE_SOURCES[name]) {
      projections.push(...researchPackageExtras(packageRoot, references))
    }
  }
  assertAliasContract(guides)
  const researchGuides = guides.filter((guide) => RESEARCH_GUIDE_SOURCES[guide.name])
  const retired = RETIRED_SKILL_NAMES.map((name) => ({
    path: path.join(repoRoot, 'skills', name),
    retired: true
  }))

  return [
    {
      path: path.join(repoRoot, 'src', 'cli', 'bundled-skill-guides.ts'),
      content: serializeEmbeddedModule(guides)
    },
    {
      path: path.join(repoRoot, 'src', 'cli', 'bundled-legacy-skill-topics.ts'),
      content: serializeLegacyTopicsModule(await buildLegacyTopics(repoRoot, researchGuides))
    },
    {
      path: path.join(repoRoot, ...ROUTING_OUTPUT.split('/')),
      content: await buildRoutingJson(repoRoot, researchGuides)
    },
    ...projections,
    ...retired
  ]
}

// Why: a research package installs whole, so its references ship beside SKILL.md.
function researchPackageExtras(packageRoot, references) {
  return references.map((reference) => ({
    path: path.join(packageRoot, 'references', `${reference.name}.md`),
    content: reference.markdown
  }))
}

/** The research skills laid out for `.agents/skills` and `.claude/skills` under `rootDirectory`. */
async function buildAgentRoots(rootDirectory, repoRoot = REPO_ROOT) {
  const packages = []
  for (const name of Object.keys(RESEARCH_GUIDE_SOURCES).sort()) {
    packages.push({
      name,
      markdown: normalizeMarkdown(await readFile(guideSourcePath(repoRoot, name), 'utf8')),
      references: await readGuideReferences(repoRoot, name)
    })
  }
  return buildAgentRootArtifacts(rootDirectory, packages)
}

async function exists(target) {
  try {
    await access(target, constants.F_OK)
    return true
  } catch {
    return false
  }
}

async function filesUnder(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory()
        ? filesUnder(path.join(directory, entry.name))
        : [path.join(directory, entry.name)]
    )
  )
  return nested.flat()
}

// Why: a research package is owned whole, so a reference dropped from the source must leave the shipped copy too.
function ownedPackageRoots(artifacts, repoRoot) {
  const skillsRoot = path.join(repoRoot, 'skills') + path.sep
  const roots = new Set()
  for (const artifact of artifacts) {
    if (artifact.content !== undefined && artifact.path.startsWith(skillsRoot)) {
      const [name] = artifact.path.slice(skillsRoot.length).split(path.sep)
      if (RESEARCH_GUIDE_SOURCES[name]) {
        roots.add(path.join(skillsRoot, name))
      }
    }
  }
  return [...roots]
}

async function orphanFiles(artifacts, repoRoot) {
  const expected = new Set(artifacts.map((artifact) => artifact.path))
  const found = await Promise.all(ownedPackageRoots(artifacts, repoRoot).map(filesUnder))
  return found.flat().filter((file) => !expected.has(file))
}

async function writeArtifacts(artifacts, repoRoot = REPO_ROOT) {
  for (const artifact of artifacts) {
    if (artifact.retired) {
      await rm(artifact.path, { recursive: true, force: true })
      continue
    }
    await mkdir(path.dirname(artifact.path), { recursive: true })
    await writeFile(artifact.path, artifact.content, 'utf8')
  }
  for (const orphan of await orphanFiles(artifacts, repoRoot)) {
    await rm(orphan, { force: true })
  }
}

async function verifyArtifacts(artifacts, repoRoot = REPO_ROOT) {
  const stale = []
  for (const artifact of artifacts) {
    if (artifact.retired) {
      if (await exists(artifact.path)) {
        stale.push(artifact.path)
      }
      continue
    }
    try {
      await access(artifact.path, constants.R_OK)
      if ((await readFile(artifact.path, 'utf8')) !== artifact.content) {
        stale.push(artifact.path)
      }
    } catch {
      stale.push(artifact.path)
    }
  }
  stale.push(...(await orphanFiles(artifacts, repoRoot)))
  if (stale.length > 0) {
    throw new Error(
      `Generated bundled skill guides are stale:\n${stale
        .map((filePath) => toPosixRelativePath(repoRoot, filePath))
        .join('\n')}\nRun node config/scripts/generate-bundled-skill-guides.mjs --write.`
    )
  }
}

async function main() {
  const emitFlag = process.argv.indexOf('--emit')
  if (emitFlag !== -1) {
    const target = process.argv[emitFlag + 1]
    if (!target || target.startsWith('--')) {
      throw new Error('Usage: generate-bundled-skill-guides.mjs --emit <directory>')
    }
    // Why: the emitted roots are agent-readable trees for projects and evals, never the checked-in packages.
    await writeArtifacts(await buildAgentRoots(path.resolve(target)), path.resolve(target))
    return
  }
  const artifacts = await buildArtifacts()
  await (process.argv.includes('--write') ? writeArtifacts : verifyArtifacts)(artifacts)
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}

export {
  CANONICAL_GUIDE_NAMES,
  GUIDE_ALIASES,
  RESEARCH_GUIDE_SOURCES,
  RETIRED_SKILL_NAMES,
  buildAgentRoots,
  guideReferenceRoot,
  guideSourcePath,
  STUB_TOPICS,
  assertAliasContract,
  buildArtifacts,
  composeFullMarkdown,
  composeStubProjection,
  frontmatterBlock,
  normalizeMarkdown,
  parseFrontmatter,
  readSharedStubBlocks,
  serializeEmbeddedModule,
  toPosixRelativePath,
  verifyArtifacts,
  writeArtifacts
}
