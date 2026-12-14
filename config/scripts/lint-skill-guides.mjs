import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { parse } from 'yaml'
import {
  CANONICAL_GUIDE_NAMES,
  RESEARCH_GUIDE_SOURCES,
  RETIRED_SKILL_NAMES,
  guideReferenceRoot,
  guideSourcePath,
  normalizeMarkdown
} from './generate-bundled-skill-guides.mjs'
import {
  MAX_REFERENCE_SUMMARY_LENGTH,
  ROUTING_SOURCE,
  referenceFrontmatter,
  skillFrontmatter,
  splitFrontmatter
} from './research-skill-projections.mjs'
import { checkListing, readListedSkills } from './skill-listing-budget.mjs'
import { fixtureCases, loadFixtures, loadReferenceFixtures } from './skill-trigger-evals.mjs'

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..')

// Why: agents list every skill description each session and re-read only the first ~5k tokens of an
// invoked skill after compaction, so size is a behaviour limit, not a style choice.
// Numbers from docs/ASTER-SKILL-AUTHORING-SPEC.md section 1, which binds them.
const LIMITS = Object.freeze({
  maxBodyLines: 300,
  maxBodyTokens: 5000,
  maxSkillBytes: 12 * 1024,
  maxReferenceChars: 7000,
  maxDescriptionChars: 400,
  targetDescriptionChars: 320,
  minDescriptionChars: 120,
  maxFrontmatterBytes: 1024,
  maxListedSkills: 13,
  maxListingChars: 4000,
  minFixturesPerKind: 8,
  maxFixturesPerKind: 12,
  minReferenceFixturesPerKind: 3,
  minDuplicateLineChars: 100,
  maxDescriptionOverlap: 0.8
})

/**
 * Findings the content wave still has to clear, keyed `rule path`. The lint fails when one of
 * these no longer fires, so each entry is deleted the moment its file is fixed (a ratchet).
 */
const PENDING_CONTENT_FINDINGS = new Set(['size/skill-bytes src/research-harness/SKILL.md'])
const USER_INVOKED_SKILLS = ['aster-research-adopt', 'aster-research-loop']
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const TRIGGER_FIRST = /^(?:Use |User-invoked: )/u
const USE_CLAUSE = /\bUse (?:when|before|after|in|to|for)\b/u
const ANGLE_BRACKET_TOKEN = /<[A-Za-z][\w.-]*>/u
const HANGUL = /[ㄱ-힝]/u

// Why a rough count: no tokenizer ships with the repo, and characters over four tracks English and
// code closely enough to guard a budget set in thousands.
function estimateTokens(text) {
  return Math.ceil(text.length / 4)
}

function bodyOf(markdown) {
  return markdown.replace(/^---[ \t]*\n[\s\S]*?\n---[ \t]*\n/u, '')
}

function words(text) {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}.]+/gu) ?? [])
}

function overlap(left, right) {
  const shared = [...left].filter((word) => right.has(word)).length
  return shared / Math.min(left.size, right.size)
}

function prose(markdown) {
  let fenced = false
  return markdown
    .split('\n')
    .filter((line) => {
      if (/^\s*(```|~~~)/u.test(line)) {
        fenced = !fenced
        return false
      }
      return !fenced
    })
    .join('\n')
}

function level2Headings(markdown) {
  return prose(markdown)
    .split('\n')
    .filter((line) => line.startsWith('## '))
    .map((line) => line.slice(3).replace(/`/gu, '').trim().toLowerCase())
}

async function readSkills(repoRoot) {
  const skills = []
  for (const name of Object.keys(RESEARCH_GUIDE_SOURCES).sort()) {
    const sourcePath = guideSourcePath(repoRoot, name)
    const markdown = normalizeMarkdown(await readFile(sourcePath, 'utf8'))
    const referenceRoot = guideReferenceRoot(repoRoot, name)
    const entries = await readdir(referenceRoot, { withFileTypes: true }).catch(() => [])
    const references = []
    for (const entry of entries) {
      references.push({
        file: entry.name,
        isFile: entry.isFile(),
        markdown: entry.isFile()
          ? normalizeMarkdown(await readFile(path.join(referenceRoot, entry.name), 'utf8'))
          : ''
      })
    }
    skills.push({
      name,
      path: path.relative(repoRoot, sourcePath).split(path.sep).join('/'),
      markdown,
      frontmatter: skillFrontmatter(markdown),
      body: bodyOf(markdown),
      references
    })
  }
  return skills
}

function checkSkillShape(skill, findings) {
  const add = (rule, message) => findings.push({ rule, path: skill.path, message })
  const { name, description } = skill.frontmatter
  if (name !== skill.name || !SKILL_NAME.test(name ?? '') || name.length > 64) {
    add(
      'frontmatter/name',
      `name must be ${skill.name} (lower-case letters, digits, hyphens; at most 64)`
    )
  }
  if (typeof description !== 'string' || description.trim() === '') {
    add('description/missing', 'description is required')
    return
  }
  if (description.length > LIMITS.maxDescriptionChars) {
    add(
      'description/length',
      `${description.length} characters; the limit is ${LIMITS.maxDescriptionChars}`
    )
  }
  const userInvokedSkill = skill.frontmatter['disable-model-invocation'] === true
  // One rule for every listed skill (spec 3.2): "<what it does>. Use when|before|in <intents>.
  // Not for <sibling> (<name>)." The trigger clause may come first; the "Not for" clause may not
  // be missing.
  if (!userInvokedSkill && !USE_CLAUSE.test(description)) {
    add('description/trigger', 'say when to use it: "... Use when <intents> ..." (spec 3.2)')
  }
  if (userInvokedSkill && !TRIGGER_FIRST.test(description) && !USE_CLAUSE.test(description)) {
    add('description/trigger', 'say when a person starts it: "Use when ..." or "User-invoked: ..."')
  }
  if (!userInvokedSkill && !/\bNot for\b/u.test(description)) {
    add('description/formula', 'end with "Not for <nearest sibling> (<its name>)" (spec 3.2)')
  }
  const token = ANGLE_BRACKET_TOKEN.exec(description)
  if (token) {
    add(
      'description/angle-bracket',
      `rephrase ${token[0]}; installers reject tags in a description`
    )
  }
  const lines = skill.body.replace(/\n$/u, '').split('\n').length
  if (lines > LIMITS.maxBodyLines) {
    add('size/lines', `${lines} lines; the limit is ${LIMITS.maxBodyLines}`)
  }
  const tokens = estimateTokens(skill.body)
  if (tokens > LIMITS.maxBodyTokens) {
    add('size/tokens', `about ${tokens} tokens; the limit is ${LIMITS.maxBodyTokens}`)
  }
  const bytes = Buffer.byteLength(skill.markdown, 'utf8')
  if (bytes > LIMITS.maxSkillBytes) {
    add('size/skill-bytes', `${bytes} bytes; the limit is ${LIMITS.maxSkillBytes}`)
  }
  const userInvoked = skill.frontmatter['disable-model-invocation'] === true
  if (userInvoked !== USER_INVOKED_SKILLS.includes(skill.name)) {
    add(
      'invocation/policy',
      userInvoked
        ? 'only the loop and adopt skills are user-invoked'
        : 'the loop and adopt skills must set disable-model-invocation: true'
    )
  }
}

function checkDescriptionOverlap(skills, findings) {
  const described = skills.filter((skill) => typeof skill.frontmatter.description === 'string')
  for (let left = 0; left < described.length; left += 1) {
    for (let right = left + 1; right < described.length; right += 1) {
      const similarity = overlap(
        words(described[left].frontmatter.description),
        words(described[right].frontmatter.description)
      )
      if (similarity > LIMITS.maxDescriptionOverlap) {
        findings.push({
          rule: 'description/duplicate',
          path: described[left].path,
          message: `description is ${Math.round(similarity * 100)}% the same words as ${described[right].name}`
        })
      }
    }
  }
}

function skillFiles(skill) {
  return [
    { path: skill.path, markdown: skill.markdown, isReference: false },
    ...skill.references
      .filter((reference) => reference.isFile)
      .map((reference) => ({
        path: `${path.posix.dirname(skill.path)}/references/${reference.file}`,
        markdown: reference.markdown,
        isReference: true
      }))
  ]
}

function checkReferences(skills, findings) {
  for (const skill of skills) {
    for (const reference of skill.references) {
      const location = `${path.posix.dirname(skill.path)}/references/${reference.file}`
      if (!reference.isFile || !reference.file.endsWith('.md')) {
        findings.push({
          rule: 'reference/nested',
          path: location,
          message: 'references are one level deep: Markdown files only'
        })
        continue
      }
      const stem = reference.file.slice(0, -3)
      if (!new RegExp(`references/${stem}\\.md|--reference ${stem}\\b`, 'u').test(skill.markdown)) {
        findings.push({
          rule: 'reference/orphan',
          path: location,
          message: `SKILL.md never says when to read ${stem}`
        })
      }
      if (reference.markdown.length > LIMITS.maxReferenceChars) {
        findings.push({
          rule: 'size/reference',
          path: location,
          message: `${reference.markdown.length} characters with frontmatter; the limit is ${LIMITS.maxReferenceChars}. Split it.`
        })
      }
      let meta = null
      try {
        meta = referenceFrontmatter(reference.markdown, location)
      } catch (error) {
        findings.push({
          rule: 'reference/frontmatter',
          path: location,
          message: error instanceof Error ? error.message : String(error)
        })
        continue
      }
      if (meta && meta.summary.length > MAX_REFERENCE_SUMMARY_LENGTH) {
        findings.push({
          rule: 'reference/summary',
          path: location,
          message: `summary is ${meta.summary.length} characters; keep it to ${MAX_REFERENCE_SUMMARY_LENGTH}`
        })
      }
      if (!meta && skill.frontmatter['disable-model-invocation'] !== true) {
        findings.push({
          rule: 'reference/frontmatter-missing',
          path: location,
          message: 'add summary, when and triggers frontmatter so the router can deliver it'
        })
      }
      // Why: an agent follows a link inside a reference with `head`, so it reads half of it (spec 3.4).
      if (/references\/[a-z0-9-]+\.md/u.test(splitFrontmatter(reference.markdown).body)) {
        findings.push({
          rule: 'reference/onward-link',
          path: location,
          message: 'references link only from SKILL.md; name the other topic in words instead'
        })
      }
    }
  }
}

// Why: a pointer names the skill it belongs to; "`aster-core` `references/x.md`" points into aster-core.
function checkPointers(skills, findings) {
  const bySkill = new Map(skills.map((skill) => [skill.name, skill]))
  const known = new Set([...CANONICAL_GUIDE_NAMES, ...Object.keys(RESEARCH_GUIDE_SOURCES)])
  for (const skill of skills) {
    for (const file of skillFiles(skill)) {
      const add = (rule, message) => findings.push({ rule, path: file.path, message })
      for (const retired of RETIRED_SKILL_NAMES) {
        if (
          new RegExp(`\`${retired}\`|skills get ${retired}\\b(?!.*--section)`, 'u').test(
            file.markdown
          )
        ) {
          add('pointer/retired-skill', `${retired} is retired; point at the skill that replaced it`)
        }
      }
      for (const [, name] of file.markdown.matchAll(/`(aster-[a-z0-9-]+)`/gu)) {
        if (!known.has(name) && !RETIRED_SKILL_NAMES.includes(name)) {
          add('pointer/unknown-skill', `\`${name}\` is not a skill`)
        }
      }
      for (const line of file.markdown.split('\n')) {
        for (const match of line.matchAll(/references\/([a-z0-9-]+)\.md/gu)) {
          const before = line.slice(Math.max(0, match.index - 80), match.index)
          const named = [...before.matchAll(/`(aster-[a-z0-9-]+)`/gu)].pop()?.[1]
          const target = bySkill.get(named ?? skill.name)
          if (target && !target.references.some((item) => item.file === `${match[1]}.md`)) {
            add('reference/missing', `${target.name} has no references/${match[1]}.md`)
          }
        }
        for (const match of line.matchAll(
          /skills get (aster-[a-z0-9-]+)((?: --[a-z]+(?: "[^"]+"|\s+[^\s`)"]+)?)*)/gu
        )) {
          const target = bySkill.get(match[1])
          if (!target) {
            continue
          }
          const referenceName = /--reference ([a-z0-9-]+)/u.exec(match[2])?.[1]
          if (
            referenceName &&
            !target.references.some((item) => item.file === `${referenceName}.md`)
          ) {
            add('reference/missing', `${target.name} has no reference ${referenceName}`)
          }
          const section = /--section (?:"([^"]+)"|(\S+))/u.exec(match[2])
          const heading = section?.[1] ?? section?.[2]
          if (heading && !level2Headings(target.markdown).includes(heading.toLowerCase())) {
            add('reference/missing', `${target.name} has no section "${heading}"`)
          }
        }
      }
    }
  }
}

function checkDuplicateLines(skills, findings) {
  const seen = new Map()
  for (const skill of skills) {
    for (const file of skillFiles(skill)) {
      for (const line of prose(file.markdown).split('\n')) {
        const normalized = line.trim().replace(/\s+/gu, ' ')
        if (normalized.length < LIMITS.minDuplicateLineChars || normalized.startsWith('|')) {
          continue
        }
        const first = seen.get(normalized)
        if (first && first !== file.path) {
          findings.push({
            rule: 'body/duplicate',
            path: file.path,
            message: `line also appears in ${first}: "${normalized.slice(0, 70)}..."`
          })
        } else if (!first) {
          seen.set(normalized, file.path)
        }
      }
    }
  }
}

async function checkRouting(repoRoot, skills, findings) {
  const entries =
    parse(await readFile(path.join(repoRoot, ...ROUTING_SOURCE.split('/')), 'utf8')) ?? []
  const routed = new Set(entries.map((entry) => entry.skill))
  for (const skill of skills) {
    const userInvoked = skill.frontmatter['disable-model-invocation'] === true
    if (!userInvoked && !routed.has(skill.name)) {
      findings.push({
        rule: 'routing/missing',
        path: ROUTING_SOURCE,
        message: `${skill.name} has no routing entry`
      })
    }
  }
}

function checkFixtures(skills, fixtures, findings) {
  const bySkill = new Map(fixtures.map((fixture) => [fixture.skill, fixture]))
  for (const skill of skills) {
    const fixture = bySkill.get(skill.name)
    if (!fixture) {
      findings.push({
        rule: 'evals/missing',
        path: 'config/skill-trigger-evals',
        message: `${skill.name} has no fixture file`
      })
      continue
    }
    const add = (message) => findings.push({ rule: 'evals/fixture', path: fixture.file, message })
    for (const [kind, list] of [
      ['shouldTrigger', fixture.shouldTrigger],
      ['nearMiss', fixture.nearMiss]
    ]) {
      if (list.length < LIMITS.minFixturesPerKind || list.length > LIMITS.maxFixturesPerKind) {
        add(
          `${kind} has ${list.length} prompts; keep ${LIMITS.minFixturesPerKind}-${LIMITS.maxFixturesPerKind}`
        )
      }
      for (const split of ['train', 'validation']) {
        if (!list.some((entry) => entry.split === split)) {
          add(`${kind} has no ${split} prompts`)
        }
      }
    }
    const prompts = fixtureCases(fixture).map((entry) => entry.prompt)
    if (new Set(prompts).size !== prompts.length) {
      add('a prompt appears twice')
    }
    if (!prompts.some((prompt) => HANGUL.test(prompt))) {
      add('add at least one Korean prompt')
    }
  }
  for (const fixture of fixtures) {
    if (!skills.some((skill) => skill.name === fixture.skill)) {
      findings.push({
        rule: 'evals/unknown-skill',
        path: fixture.file,
        message: `${fixture.skill} is not a research skill`
      })
    }
  }
}

/** Drops findings the content wave still owes, and flags allowances whose finding is gone. */
function withPendingAllowances(findings) {
  const fired = new Set(findings.map((finding) => `${finding.rule} ${finding.path}`))
  const stale = [...PENDING_CONTENT_FINDINGS]
    .filter((key) => !fired.has(key))
    .map((key) => ({
      rule: 'lint/stale-allowance',
      path: 'config/scripts/lint-skill-guides.mjs',
      message: `"${key}" no longer fires; delete it from PENDING_CONTENT_FINDINGS`
    }))
  return [
    ...findings.filter(
      (finding) => !PENDING_CONTENT_FINDINGS.has(`${finding.rule} ${finding.path}`)
    ),
    ...stale
  ]
}

/** Per-reference router fixtures (spec 7.3): a real reference, three cases of each kind. */
function checkReferenceFixtures(skills, fixtures, findings) {
  for (const fixture of fixtures) {
    const add = (message) =>
      findings.push({ rule: 'evals/reference-fixture', path: fixture.file, message })
    const skill = skills.find((candidate) => candidate.name === fixture.skill)
    if (!skill?.references.some((reference) => reference.file === `${fixture.reference}.md`)) {
      add(`${fixture.skill} has no reference ${fixture.reference}`)
      continue
    }
    for (const kind of ['shouldTrigger', 'nearMiss']) {
      const count = (fixture[kind] ?? []).length
      if (count < LIMITS.minReferenceFixturesPerKind) {
        add(
          `${fixture.reference}: ${kind} has ${count} prompts; keep at least ${LIMITS.minReferenceFixturesPerKind}`
        )
      }
    }
    const prompts = [...(fixture.shouldTrigger ?? []), ...(fixture.nearMiss ?? [])].map(
      (entry) => entry.prompt
    )
    if (!prompts.some((prompt) => HANGUL.test(prompt))) {
      add(`${fixture.reference}: add at least one Korean prompt`)
    }
    for (const action of fixture.actions ?? []) {
      if (!['Bash', 'Read', 'Edit', 'Write'].includes(action.tool)) {
        add(`${fixture.reference}: an action's tool is Bash, Read, Edit or Write`)
      }
    }
  }
}

async function lintSkillGuides(repoRoot = REPO_ROOT, { allowPending = true } = {}) {
  const findings = []
  const skills = await readSkills(repoRoot)
  skills.forEach((skill) => checkSkillShape(skill, findings))
  checkDescriptionOverlap(skills, findings)
  checkReferences(skills, findings)
  checkPointers(skills, findings)
  checkDuplicateLines(skills, findings)
  await checkRouting(repoRoot, skills, findings)
  checkFixtures(skills, await loadFixtures(repoRoot), findings)
  checkReferenceFixtures(skills, await loadReferenceFixtures(repoRoot), findings)
  const listed = await readListedSkills(repoRoot, CANONICAL_GUIDE_NAMES)
  const listing = checkListing(listed, findings, LIMITS)
  return {
    findings: allowPending ? withPendingAllowances(findings) : findings,
    skills,
    listed,
    listing
  }
}

function formatReport({ skills, listed, listing }) {
  const rows = skills.map((skill) => {
    const description = skill.frontmatter.description ?? ''
    return [
      skill.name,
      `${skill.markdown.length} bytes`,
      `${skill.body.split('\n').length} lines`,
      `~${estimateTokens(skill.body)} tokens`,
      `${skill.references.length} references`,
      `description ${description.length} chars`
    ].join('  ')
  })
  const listedRows = listed.map(
    (skill) =>
      `  ${skill.name.padEnd(26)} ${String(skill.name.length + (skill.frontmatter.description ?? '').length).padStart(4)}`
  )
  return [
    ...rows,
    `listed skills ${listing.count}/${LIMITS.maxListedSkills}, name + description ${listing.characters}/${LIMITS.maxListingChars} characters`,
    ...listedRows
  ].join('\n')
}

async function main() {
  const report = await lintSkillGuides()
  if (process.argv.includes('--report')) {
    process.stdout.write(`${formatReport(report)}\n`)
  }
  const { findings } = report
  if (findings.length > 0) {
    process.stderr.write(
      `${findings.map((finding) => `${finding.rule}  ${finding.path}: ${finding.message}`).join('\n')}\n`
    )
    process.exitCode = 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}

export { LIMITS, USER_INVOKED_SKILLS, estimateTokens, formatReport, lintSkillGuides }
