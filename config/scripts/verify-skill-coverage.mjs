// Checks that text moved out of a retired skill section still exists in the skill that replaced it.
// A manifest in config/skill-coverage lists, for each block of the old section, the code spans it
// carried and the files (SKILL.md or references/<name>.md) that now hold it; the default mode fails
// when a file is gone or a span is no longer there. `--init` derives a manifest from the old text.
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..')
const MANIFEST_DIRECTORY = 'config/skill-coverage'
const SKILL_DIRECTORY = 'src/research-harness/skills'
const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'your', 'its', 'one', 'each', 'only'])
const SPAN_MATCH = 0.8
const SHINGLE = 4
const MAX_HOMES = 4
const HOME_COVERAGE = 0.9

function words(text) {
  const found = text.match(/[A-Za-z_][A-Za-z0-9_.-]{2,}/gu) ?? []
  return found.filter((word) => !STOP_WORDS.has(word.toLowerCase()))
}

function codeSpans(text) {
  const spans = [...text.matchAll(/`([^`\n]+)`/gu)].map((match) => match[1])
  return [...new Set(spans)].filter((span) => words(span).length > 0)
}

function squash(text) {
  return text.replace(/\s+/gu, ' ')
}

// Why a share of words, not the whole span: a moved sentence may reword the glue around a call.
function spanPresent(span, corpus, vocabulary) {
  if (squash(corpus).includes(squash(span))) {
    return true
  }
  const parts = words(span)
  return parts.filter((word) => vocabulary.has(word)).length / parts.length >= SPAN_MATCH
}

function shingles(text) {
  const tokens = text
    .toLowerCase()
    .replace(/[`*_]/gu, '')
    .match(/[\p{L}\p{N}][\p{L}\p{N}.'-]*/gu)
  const found = new Set()
  for (let index = 0; index + SHINGLE <= (tokens?.length ?? 0); index += 1) {
    found.add(tokens.slice(index, index + SHINGLE).join(' '))
  }
  return found
}

/** The blocks of one old section: paragraphs, list runs and code fences split at blank lines. */
function splitBlocks(sectionText) {
  const blocks = []
  let current = []
  let fenced = false
  for (const line of sectionText.split('\n')) {
    fenced = /^\s*```/u.test(line) ? !fenced : fenced
    if (!fenced && line.trim() === '' && current.length > 0) {
      blocks.push(current.join('\n'))
      current = []
    } else if (line.trim() !== '' || fenced) {
      current.push(line)
    }
  }
  return current.length > 0 ? [...blocks, current.join('\n')] : blocks
}

function sectionOf(markdown, heading) {
  const lines = markdown.split('\n')
  const start = lines.indexOf(`## ${heading}`)
  if (start === -1) {
    throw new Error(`No "## ${heading}" section in the old text`)
  }
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '))
  return lines.slice(start, end === -1 ? undefined : end).join('\n')
}

async function skillFiles(repoRoot, skill) {
  const root = path.join(repoRoot, ...SKILL_DIRECTORY.split('/'), skill)
  const names = (await readdir(path.join(root, 'references'))).filter((n) => n.endsWith('.md'))
  const files = new Map()
  for (const name of ['SKILL.md', ...names.sort().map((n) => `references/${n}`)]) {
    files.set(name, await readFile(path.join(root, name), 'utf8'))
  }
  return files
}

/** Greedy cover: the files that hold the most of the block's phrases, until nine in ten are held. */
function homesFor(block, files) {
  const wanted = shingles(block)
  const sets = [...files].map(([name, text]) => [name, shingles(text)])
  const left = new Set(wanted)
  const homes = []
  while (homes.length < MAX_HOMES && left.size > wanted.size * (1 - HOME_COVERAGE)) {
    const best = sets
      .map(([name, held]) => [name, [...left].filter((item) => held.has(item)).length])
      .sort((a, b) => b[1] - a[1])[0]
    if (!best || best[1] === 0) {
      break
    }
    homes.push(best[0])
    sets.find(([name]) => name === best[0])[1].forEach((item) => left.delete(item))
  }
  return { homes, coverage: wanted.size === 0 ? 1 : 1 - left.size / wanted.size }
}

async function buildManifest({ repoRoot, skill, source, oldText, heading }) {
  const files = await skillFiles(repoRoot, skill)
  const blocks = splitBlocks(sectionOf(oldText, heading)).map((block) => {
    const { homes, coverage } = homesFor(block, files)
    const lead = squash(block.split('\n')[0]).slice(0, 80)
    return { lead, homes, spans: codeSpans(block), coverage: Math.round(coverage * 100) / 100 }
  })
  return { skill, source, blocks }
}

async function checkManifest(repoRoot, manifest) {
  const findings = []
  const files = await skillFiles(repoRoot, manifest.skill)
  for (const block of manifest.blocks) {
    const where = `${manifest.skill}: "${block.lead}"`
    const missing = block.homes.filter((home) => !files.has(home))
    if (block.homes.length === 0 || missing.length > 0) {
      findings.push(`${where}: no home${missing.length ? ` (${missing.join(', ')} is gone)` : ''}`)
      continue
    }
    const corpus = block.homes.map((home) => files.get(home)).join('\n')
    const vocabulary = new Set(words(corpus))
    for (const span of block.spans.filter((item) => !spanPresent(item, corpus, vocabulary))) {
      findings.push(`${where}: \`${span}\` is not in ${block.homes.join(' or ')}`)
    }
  }
  return findings
}

async function readManifests(repoRoot) {
  const directory = path.join(repoRoot, ...MANIFEST_DIRECTORY.split('/'))
  const names = (await readdir(directory)).filter((name) => name.endsWith('.json')).sort()
  return Promise.all(
    names.map(async (name) => JSON.parse(await readFile(path.join(directory, name), 'utf8')))
  )
}

function option(argv, name) {
  const index = argv.indexOf(name)
  return index === -1 ? undefined : argv[index + 1]
}

async function main(argv = process.argv.slice(2)) {
  if (argv.includes('--init')) {
    const oldText = await readFile(option(argv, '--old'), 'utf8')
    const manifest = await buildManifest({
      repoRoot: REPO_ROOT,
      skill: option(argv, '--skill'),
      source: option(argv, '--source') ?? option(argv, '--old'),
      oldText,
      heading: option(argv, '--heading')
    })
    process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`)
    return
  }
  const findings = []
  for (const manifest of await readManifests(REPO_ROOT)) {
    findings.push(...(await checkManifest(REPO_ROOT, manifest)))
  }
  if (findings.length > 0) {
    process.stderr.write(`${findings.join('\n')}\n`)
    process.exitCode = 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}

export { buildManifest, checkManifest, codeSpans, readManifests, sectionOf, splitBlocks }
