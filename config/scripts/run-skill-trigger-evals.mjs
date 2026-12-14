import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import {
  RESEARCH_GUIDE_SOURCES,
  guideSourcePath,
  parseFrontmatter
} from './generate-bundled-skill-guides.mjs'
import { skillFrontmatter } from './research-skill-projections.mjs'
import {
  ROUTER_GATES,
  evaluateReferenceRouting,
  readRoutingJson,
  summarizeReferenceRouting
} from './skill-reference-router-eval.mjs'
import {
  SPLITS,
  buildSelectionPrompt,
  loadFixtures,
  loadReferenceFixtures,
  parseSelection,
  routedSkills,
  scoreSkill
} from './skill-trigger-evals.mjs'

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..')
const USAGE = `Usage: node config/scripts/run-skill-trigger-evals.mjs [--mode routing|references|model] [--split train|validation|all] [--skill <name>] [--json] [--strict]
  routing (default)  offline: scores the prompt keywords in resources/skills/routing.json. No model runs.
  references         offline: the hook runtime's reference router on per-reference fixtures (actions,
                     prompts, near misses, small talk). --strict exits 1 below the spec 7.3 gates.
  model              pipes one selection prompt per fixture to --command and scores the skills it names.
                     Needs --command "<shell command that reads stdin>" and --confirm, so a model is never called by accident.
Not part of CI. Tune descriptions on --split train, then check --split validation once.`

function parseArguments(argv) {
  const options = {
    mode: 'routing',
    split: 'all',
    skill: null,
    json: false,
    confirm: false,
    strict: false,
    command: null
  }
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--json') {
      options.json = true
    } else if (flag === '--confirm') {
      options.confirm = true
    } else if (flag === '--strict') {
      options.strict = true
    } else if (['--mode', '--split', '--skill', '--command'].includes(flag)) {
      const value = argv[index + 1]
      if (value === undefined || value.startsWith('--')) {
        throw new Error(`${flag} needs a value.\n${USAGE}`)
      }
      options[flag.slice(2)] = value
      index += 1
    } else {
      throw new Error(`Unknown option ${flag}.\n${USAGE}`)
    }
  }
  if (!['routing', 'references', 'model'].includes(options.mode)) {
    throw new Error(`--mode must be routing, references or model.\n${USAGE}`)
  }
  if (options.split !== 'all' && !SPLITS.includes(options.split)) {
    throw new Error(`--split must be train, validation or all.\n${USAGE}`)
  }
  return options
}

function runCommand(command, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, { shell: true, stdio: ['pipe', 'pipe', 'inherit'] })
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
    })
    child.once('error', reject)
    child.once('close', (code) =>
      code === 0 ? resolve(output) : reject(new Error(`${command} exited with ${code}`))
    )
    child.stdin.end(input)
  })
}

async function modelInvocableSkills(repoRoot) {
  const skills = []
  for (const name of Object.keys(RESEARCH_GUIDE_SOURCES).sort()) {
    const markdown = await readFile(guideSourcePath(repoRoot, name), 'utf8')
    if (skillFrontmatter(markdown)['disable-model-invocation'] !== true) {
      skills.push({ name, description: parseFrontmatter(markdown, name).description })
    }
  }
  return skills
}

async function chooserFor(options, repoRoot) {
  if (options.mode === 'routing') {
    const routing = JSON.parse(
      await readFile(path.join(repoRoot, 'resources', 'skills', 'routing.json'), 'utf8')
    )
    return (prompt) => routedSkills(prompt, routing)
  }
  if (!options.command || !options.confirm) {
    throw new Error(`Model mode needs --command and --confirm.\n${USAGE}`)
  }
  const skills = await modelInvocableSkills(repoRoot)
  return async (prompt) =>
    parseSelection(await runCommand(options.command, buildSelectionPrompt(skills, prompt)))
}

async function runEvals(options, repoRoot = REPO_ROOT) {
  const choose = await chooserFor(options, repoRoot)
  const fixtures = (await loadFixtures(repoRoot)).filter(
    (fixture) => options.skill === null || fixture.skill === options.skill
  )
  if (fixtures.length === 0) {
    throw new Error(`No fixtures for ${options.skill}.`)
  }
  const results = []
  for (const fixture of fixtures) {
    // Why: a user-invoked skill is never routed to, so only its explicit-call prompts are scored in model mode.
    results.push({
      invocation: fixture.invocation,
      ...(await scoreSkill(fixture, choose, options.split))
    })
  }
  return results
}

function formatTable(results) {
  const rows = results.map((result) => {
    const recall = result.invocation === 'user' ? 'n/a' : `${result.hits}/${result.positives}`
    const falsePositives = `${result.falsePositives.length}/${result.negatives}`
    const note = result.invocation === 'user' ? 'user-invoked' : ''
    return `${result.skill.padEnd(26)} recall ${recall.padEnd(6)} false positives ${falsePositives.padEnd(6)} ${note}`
  })
  return rows.join('\n')
}

/** Per-reference router scores and the spec gates; `null` when no reference fixture exists yet. */
async function runReferenceEvals(options, repoRoot = REPO_ROOT) {
  const fixtures = (await loadReferenceFixtures(repoRoot)).filter(
    (fixture) => options.skill === null || fixture.skill === options.skill
  )
  const evaluation = await evaluateReferenceRouting(
    repoRoot,
    fixtures,
    await readRoutingJson(repoRoot)
  )
  return { ...evaluation, summary: summarizeReferenceRouting(evaluation), gates: ROUTER_GATES }
}

function formatReferenceTable({ results, smallTalk, summary }) {
  const percent = (value) => `${Math.round(value * 100)}%`
  const rows = results.map(
    (result) =>
      `${result.key.padEnd(44)} actions ${result.actions.hits}/${result.actions.total}  prompts ${result.prompts.hits}/${result.prompts.total} (bodies ${result.prompts.bodies})  near-miss bodies ${result.nearMiss.bodies}/${result.nearMiss.total}`
  )
  return [
    ...rows,
    `small talk stood down ${smallTalk.filter((entry) => entry.standDown).length}/${smallTalk.length}`,
    `action recall ${percent(summary.actionRecall)}  prompt recall ${percent(summary.promptRecall)}  false bodies ${percent(summary.falseBodyRate)}  ${summary.passed ? 'gates met' : 'gates NOT met'}`
  ].join('\n')
}

async function main() {
  const options = parseArguments(process.argv.slice(2))
  if (options.mode === 'references') {
    const report = await runReferenceEvals(options)
    process.stdout.write(
      options.json ? `${JSON.stringify(report, null, 2)}\n` : `${formatReferenceTable(report)}\n`
    )
    if (options.strict && !report.summary.passed) {
      process.exitCode = 1
    }
    return
  }
  const results = await runEvals(options)
  process.stdout.write(
    options.json ? `${JSON.stringify(results, null, 2)}\n` : `${formatTable(results)}\n`
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}

export { formatReferenceTable, formatTable, parseArguments, runEvals, runReferenceEvals }
