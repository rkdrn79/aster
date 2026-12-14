import { execFile, execFileSync } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..')
const SKILLS_DIRECTORY = 'src/research-harness/skills'
const MIN_UNIT_WORDS = 6
const COVERED_AT = 0.6
const USAGE = `Usage: node config/scripts/check-skill-coverage.mjs --old <git-rev>:<path>[#<level-2 heading>]... --skill <name>... [--json]
Splits each old text into sentences and bullets, then reports every one whose words are not
found together (60%) in a single sentence or neighbouring pair of the new skills' SKILL.md and
references. The "no loss" gate for moving guidance between skills. Exit 1 when something is missing.

       node config/scripts/check-skill-coverage.mjs --identifiers [--old <git-rev>:<path>[#<level-2 heading>]...] [--skill <name>...] [--json]
Checks identifiers instead of sentences: every backticked command, flag, environment name, record
field and file name of each old level-2 section must appear somewhere in the new skills. With no
--old it checks the built-in list (the old track text, the retired verify and start skills, and
aster-core, aster-experiment-design and aster-gpu before the experiment split) against the six
experiment skills. Exit 1 when something is missing.`

// Why: the old texts of the experiment split are read from Git, so the check needs no copy of them.
const OLD_HARNESS_REF = 'b2a6d1470f'
const PRE_SPLIT_REF = 'e3f55a60db'
const TRACK = { ref: OLD_HARNESS_REF, path: 'src/research-harness/track/SKILL.md' }

// `sections` limits the check to headings this wave moved; omit it to check the whole file.
const SOURCES = [
  {
    name: 'track: core, run and design sections',
    ...TRACK,
    sections: [
      '(top)',
      'Token discipline',
      'This conversation and the Experiment',
      'Before planning',
      'Experiments',
      'Launch every run through `run exec`',
      'When you cannot wrap the process',
      'When a Run ends',
      'Every number in the paper gets a claim',
      'Quality checks and proposals',
      'Experiment agent',
      'Experiment design',
      'Workbench handoff',
      'Papers for the Library',
      'Rules'
    ]
  },
  {
    name: 'aster-core before this wave',
    // Why: the retired verify skill's pointer is replaced by aster-review.
    allowMissing: ['aster-research-verify'],
    ref: PRE_SPLIT_REF,
    path: `${SKILLS_DIRECTORY}/aster-core/SKILL.md`
  },
  {
    name: 'aster-experiment-design before this wave',
    ref: PRE_SPLIT_REF,
    path: `${SKILLS_DIRECTORY}/aster-experiment-design/SKILL.md`
  },
  { name: 'aster-gpu (retired)', ref: PRE_SPLIT_REF, path: 'skill-guides/aster-gpu.md' },
  {
    name: 'aster-research-verify (retired)',
    // Why: the retired track skill is replaced by aster-core and the skills split from it.
    allowMissing: ['aster-research-track'],
    ref: OLD_HARNESS_REF,
    path: 'src/research-harness/verify/SKILL.md'
  },
  {
    name: 'aster-research-start (retired)',
    allowMissing: ['aster-research-track'],
    ref: OLD_HARNESS_REF,
    path: 'src/research-harness/start/SKILL.md'
  }
]

/** The skills the built-in identifier check reads. */
const IDENTIFIER_SKILLS = [
  'aster-core',
  'aster-experiment-design',
  'aster-runs',
  'aster-analysis',
  'aster-review',
  'aster-debug'
]

const STOP = new Set(
  'the a an of to in and or for on with by is are was were be this that these those it its we as at from which than into their can not then each every'.split(
    ' '
  )
)

function words(text) {
  return new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu) ?? [])
      .map((word) => word.replace(/(?:ing|ed|es|s)$/u, ''))
      .filter((word) => word.length > 2 && !STOP.has(word))
  )
}

function stripFrontmatter(markdown) {
  return markdown.replace(/^---[ \t]*\n[\s\S]*?\n---[ \t]*\n/u, '')
}

/** The old text cut at `## ` headings (`### ` stays inside its section); text before the first is "(top)". */
function splitSections(markdown) {
  const parts = [{ heading: '(top)', lines: [] }]
  let fenced = false
  for (const line of stripFrontmatter(markdown).split('\n')) {
    if (/^\s*(```|~~~)/u.test(line)) {
      fenced = !fenced
    }
    const heading = !fenced && /^## (.+)$/u.exec(line)
    if (heading) {
      parts.push({ heading: heading[1].trim(), lines: [] })
    } else {
      parts.at(-1).lines.push(line)
    }
  }
  return parts.map((part) => ({ heading: part.heading, text: part.lines.join('\n') }))
}

function plainHeading(heading) {
  return heading.replace(/`/gu, '').trim()
}

/** Level-2 heading text (backticks removed) mapped to the markdown under it; text before the first heading is "". */
function sections(markdown) {
  const result = new Map()
  for (const part of splitSections(markdown)) {
    result.set(part.heading === '(top)' ? '' : plainHeading(part.heading), part.text)
  }
  return result
}

function sentences(text) {
  return (
    text
      .replace(/<!--[\s\S]*?-->/gu, ' ')
      // A table row is one unit per cell, so a row that moved into a list is still found.
      .replace(/^\s*\|?\s*[-: |]+\|\s*$/gmu, ' ')
      .replace(/\s+\|\s+/gu, '\n\n')
      .split(/\n\s*\n|\n(?=\s*(?:[-*]|\d+\.)\s)|(?<=[.;!?])\s+(?=[A-Z0-9`"'(*])/u)
      .map((part) => part.replace(/\s+/gu, ' ').trim())
      .filter(Boolean)
  )
}

function units(text) {
  return sentences(text).filter((unit) => words(unit).size >= MIN_UNIT_WORDS)
}

function windows(text) {
  const parts = sentences(text)
  return [
    ...parts,
    ...parts.slice(1).map((part, index) => `${parts[index]} ${part}`),
    ...parts.slice(2).map((part, index) => `${parts[index]} ${parts[index + 1]} ${part}`)
  ].map((unit) => ({ unit, words: words(unit) }))
}

function coverage(unit, index) {
  const wanted = words(unit)
  let best = { score: 0, file: null }
  for (const { file, windows: candidates } of index) {
    for (const candidate of candidates) {
      let shared = 0
      for (const word of wanted) {
        if (candidate.words.has(word)) {
          shared += 1
        }
      }
      const score = shared / wanted.size
      if (score > best.score) {
        best = { score, file }
      }
    }
  }
  return best
}

/** `<rev>:<path>[#<heading>]` as the Git source the readers below take. */
function parseOldSpec(spec) {
  const [reference, heading] = spec.split('#')
  const colon = reference.indexOf(':')
  return {
    name: spec,
    ref: reference.slice(0, colon),
    path: reference.slice(colon + 1),
    ...(heading === undefined ? {} : { sections: [heading] })
  }
}

async function readOld(spec) {
  const source = parseOldSpec(spec)
  const { stdout } = await execFileAsync('git', ['show', `${source.ref}:${source.path}`], {
    cwd: REPO_ROOT,
    maxBuffer: 64 * 1024 * 1024
  })
  if (!source.sections) {
    return { label: `${source.ref}:${source.path}`, text: stdout }
  }
  const body = sections(stdout).get(plainHeading(source.sections[0]))
  if (body === undefined) {
    throw new Error(`${source.ref}:${source.path} has no "## ${source.sections[0]}" section`)
  }
  return { label: spec, text: body }
}

/** Every skill's SKILL.md and references as `{ name, file }`, in a stable order. */
async function skillFiles(skills, repoRoot = REPO_ROOT) {
  const files = []
  for (const skill of skills) {
    const directory = path.join(repoRoot, ...SKILLS_DIRECTORY.split('/'), skill)
    files.push({ name: `${skill}/SKILL.md`, file: path.join(directory, 'SKILL.md') })
    const references = await readdir(path.join(directory, 'references')).catch(() => [])
    for (const name of references.filter((entry) => entry.endsWith('.md')).sort()) {
      files.push({
        name: `${skill}/references/${name}`,
        file: path.join(directory, 'references', name)
      })
    }
  }
  return files
}

async function readNew(skills) {
  const index = []
  for (const { name, file } of await skillFiles(skills)) {
    index.push({ file: name, windows: windows(stripFrontmatter(await readFile(file, 'utf8'))) })
  }
  return index
}

/** Every unit of `oldTexts` not covered by `skills`, plus a per-file tally of where the rest went. */
async function checkCoverage(oldSpecs, skills) {
  const index = await readNew(skills)
  const results = []
  for (const spec of oldSpecs) {
    const old = await readOld(spec)
    const checked = units(old.text)
    const missing = []
    const homes = new Map()
    for (const unit of checked) {
      const best = coverage(unit, index)
      if (best.score >= COVERED_AT) {
        homes.set(best.file, (homes.get(best.file) ?? 0) + 1)
      } else {
        missing.push({ unit, score: Number(best.score.toFixed(2)), nearest: best.file })
      }
    }
    results.push({
      source: old.label,
      units: checked.length,
      missing,
      homes: Object.fromEntries(homes)
    })
  }
  return results
}

function gitShow(source) {
  return execFileSync('git', ['show', `${source.ref}:${source.path}`], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  })
}

// Why: commands, flags, environment names, record fields and file names are what an agent loses when a rewrite drops a line.
const IDENTIFIER =
  /--[a-z][a-z-]*|\b[a-z]+(?:[-_.][a-z0-9]+)+\b|\b[A-Z][A-Z0-9_]{3,}\b|\b(?:claim|run|quality|proposal|rate|plan|brief|loop|analysis|library|state|log|watch|wait|gpu|organize|preflight|verify|check|validate|context|experiment|media|papers|rules)\s+(?:exec|add|audit|scan|refresh|list|show|finish|annotate|submit|status|set|new|check|resolve|launched|decide|handoff|premortem|estimate|overview|costs|digest|search|note|brief)\b/gu

function identifiersOf(text) {
  const found = new Set()
  const spans = [...text.matchAll(/`([^`\n]+)`/gu)].map((match) => match[1])
  const fences = [...text.matchAll(/```[^\n]*\n([\s\S]*?)```/gu)].map((match) => match[1])
  for (const chunk of [...spans, ...fences]) {
    for (const match of chunk.matchAll(IDENTIFIER)) {
      found.add(match[0].replace(/\s+/gu, ' '))
    }
  }
  return found
}

/** The new skills' text as one line, frontmatter removed (agents never see it). */
async function readCorpus(skills = IDENTIFIER_SKILLS, repoRoot = REPO_ROOT) {
  const parts = []
  for (const { file } of await skillFiles(skills, repoRoot)) {
    parts.push(stripFrontmatter(await readFile(file, 'utf8').catch(() => '')))
  }
  return parts.join('\n').replace(/\s+/gu, ' ')
}

/** One row per old section: the identifiers it names and the ones no new skill text contains. */
function coverageReport(source, corpus) {
  const wanted = source.sections?.map(plainHeading)
  const parts = splitSections(gitShow(source)).filter(
    (part) => !wanted || wanted.includes(plainHeading(part.heading))
  )
  return parts.map((part) => {
    const identifiers = [...identifiersOf(part.text)]
    const missing = identifiers.filter(
      (identifier) =>
        !corpus.includes(identifier) && !(source.allowMissing ?? []).includes(identifier)
    )
    return { source: source.name, heading: part.heading, total: identifiers.length, missing }
  })
}

function parseArguments(argv) {
  const options = { old: [], skill: [], json: false }
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--json') {
      options.json = true
    } else if (flag === '--identifiers') {
      options.identifiers = true
    } else if (flag === '--old' || flag === '--skill') {
      const value = argv[index + 1]
      if (value === undefined || value.startsWith('--')) {
        throw new Error(`${flag} needs a value.\n${USAGE}`)
      }
      options[flag.slice(2)].push(value)
      index += 1
    } else {
      throw new Error(`Unknown option ${flag}.\n${USAGE}`)
    }
  }
  if (!options.identifiers && (options.old.length === 0 || options.skill.length === 0)) {
    throw new Error(USAGE)
  }
  return options
}

async function runIdentifiers(options) {
  const skills = options.skill.length > 0 ? options.skill : IDENTIFIER_SKILLS
  const sources = options.old.length > 0 ? options.old.map(parseOldSpec) : SOURCES
  const corpus = await readCorpus(skills)
  const rows = sources.flatMap((source) => coverageReport(source, corpus))
  if (options.json) {
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`)
  } else {
    for (const row of rows) {
      const state = row.missing.length === 0 ? 'ok' : `MISSING ${row.missing.join(', ')}`
      process.stdout.write(
        `${row.source} / ${row.heading}: ${row.total - row.missing.length}/${row.total} ${state}\n`
      )
    }
  }
  return rows.some((row) => row.missing.length > 0)
}

async function runSentences(options) {
  const results = await checkCoverage(options.old, options.skill)
  if (options.json) {
    process.stdout.write(`${JSON.stringify(results, null, 2)}\n`)
  } else {
    for (const result of results) {
      process.stdout.write(
        `${result.source}: ${result.units - result.missing.length}/${result.units} covered\n`
      )
      for (const [file, count] of Object.entries(result.homes)) {
        process.stdout.write(`  ${String(count).padStart(4)}  ${file}\n`)
      }
      for (const entry of result.missing) {
        process.stdout.write(
          `  MISSING (${entry.score}, nearest ${entry.nearest}): ${entry.unit.slice(0, 200)}\n`
        )
      }
    }
  }
  return results.some((result) => result.missing.length > 0)
}

async function main() {
  const options = parseArguments(process.argv.slice(2))
  const missing = options.identifiers ? await runIdentifiers(options) : await runSentences(options)
  process.exitCode = missing ? 1 : 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}

export {
  IDENTIFIER_SKILLS,
  SOURCES,
  checkCoverage,
  coverage,
  coverageReport,
  identifiersOf,
  parseArguments,
  readCorpus,
  sections,
  splitSections,
  units,
  words
}
