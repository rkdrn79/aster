// The global skill listing budget (spec section 1 and 2): every skill an agent lists by default
// must fit within 13 skills and 4,000 characters of name plus description, each description one
// folded line of at most 400 characters with no angle brackets.
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ASTER_OPTIONAL_SKILLS } from '../../src/shared/aster-skill-catalog.ts'
import { guideSourcePath, normalizeMarkdown } from './generate-bundled-skill-guides.mjs'
import { skillFrontmatter, splitFrontmatter } from './research-skill-projections.mjs'

// Why: skills outside the research harness still cost listing space on every turn; the plugin
// skill rides in every structured chat.
const LISTED_PLUGIN_SKILLS = ['resources/native-chat-visuals/skills/orca-chat-visuals/SKILL.md']
const RESERVED_SKILL_NAME = /^(?:synced|ship|steward|anthropic-skills.*)$/u
const ASTER_SKILL_NAME = /^aster-[a-z0-9]+(?:-[a-z0-9]+)*$/u

function frontmatterText(markdown) {
  return splitFrontmatter(markdown).yaml ?? ''
}

/**
 * Every skill an agent lists by default: the app guides and research skills Aster installs
 * (optional ones only when switched on, so not here), minus user-invoked ones, plus the chat
 * plugin's skill. Claude drops descriptions past its budget, least-used first (spec 2).
 */
async function readListedSkills(repoRoot, canonicalNames) {
  const listed = []
  const sources = [
    ...canonicalNames
      .filter((name) => !ASTER_OPTIONAL_SKILLS.includes(name))
      .map((name) => ({ name, file: guideSourcePath(repoRoot, name) })),
    ...LISTED_PLUGIN_SKILLS.map((relative) => ({
      name: path.basename(path.dirname(relative)),
      file: path.join(repoRoot, ...relative.split('/')),
      plugin: true
    }))
  ]
  for (const source of sources) {
    let markdown
    try {
      markdown = normalizeMarkdown(await readFile(source.file, 'utf8'))
    } catch (error) {
      if (source.plugin && error?.code === 'ENOENT') {
        continue
      }
      throw error
    }
    const frontmatter = skillFrontmatter(markdown)
    if (frontmatter['disable-model-invocation'] === true) {
      continue
    }
    listed.push({
      name: source.name,
      plugin: Boolean(source.plugin),
      path: path.relative(repoRoot, source.file).split(path.sep).join('/'),
      frontmatter,
      frontmatterBytes: Buffer.byteLength(frontmatterText(markdown), 'utf8')
    })
  }
  return listed
}

function checkListing(listed, findings, LIMITS) {
  let characters = 0
  for (const skill of listed) {
    const add = (rule, message) => findings.push({ rule, path: skill.path, message })
    const { name, description } = skill.frontmatter
    if (typeof name !== 'string' || name !== skill.name) {
      add('listing/name', `name must equal the folder name ${skill.name}`)
    } else if (!skill.plugin && !ASTER_SKILL_NAME.test(name)) {
      add('listing/name', `${name} must match aster-<kebab-name>`)
    }
    if (RESERVED_SKILL_NAME.test(skill.name)) {
      add('listing/name', `${skill.name} is a name Claude Code refuses or reserves`)
    }
    for (const key of ['when_to_use', 'compatibility']) {
      if (Object.hasOwn(skill.frontmatter, key)) {
        add('listing/frontmatter', `drop \`${key}\`; put when-to-use text in the description`)
      }
    }
    if (skill.frontmatterBytes > LIMITS.maxFrontmatterBytes) {
      add(
        'listing/frontmatter',
        `frontmatter is ${skill.frontmatterBytes} bytes; keep it under ${LIMITS.maxFrontmatterBytes}`
      )
    }
    if (typeof description !== 'string' || !description.trim()) {
      add('listing/description', 'a listed skill needs a description')
      continue
    }
    if (/[\r\n]/u.test(description.trim())) {
      add('listing/description', 'the description must fold to one line (use `>-`, no blank lines)')
    }
    if (/[<>]/u.test(description)) {
      add('listing/description', 'no < or > in a description; Claude shows them as &lt; &gt;')
    }
    if (description.length > LIMITS.maxDescriptionChars) {
      add(
        'listing/description',
        `${description.length} characters; the hard limit is ${LIMITS.maxDescriptionChars}`
      )
    }
    if (description.length < LIMITS.minDescriptionChars) {
      add(
        'listing/description',
        `${description.length} characters; say what it does, when to use it and what not for (at least ${LIMITS.minDescriptionChars})`
      )
    }
    characters += skill.name.length + description.length
  }
  if (listed.length > LIMITS.maxListedSkills) {
    findings.push({
      rule: 'listing/count',
      path: 'skills',
      message: `${listed.length} listed skills (${listed.map((skill) => skill.name).join(', ')}); the budget is ${LIMITS.maxListedSkills}. Make one optional or user-invoked.`
    })
  }
  if (characters > LIMITS.maxListingChars) {
    findings.push({
      rule: 'listing/characters',
      path: 'skills',
      message: `listed names and descriptions total ${characters} characters; the budget is ${LIMITS.maxListingChars}`
    })
  }
  return { count: listed.length, characters }
}

export { LISTED_PLUGIN_SKILLS, checkListing, readListedSkills }
