// Offline router eval per reference: scores the prompt keywords of resources/skills/routing.json
// against the `references` block of a fixture in config/skill-trigger-evals (3 or more should-trigger
// and 3 or more near-miss prompts per reference). No model runs. Exits 1 when a gate fails.
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { loadFixtures } from './skill-trigger-evals.mjs'

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..')
const GATES = Object.freeze({ minPerKind: 3, minRecall: 0.9, maxFalseInjection: 0.05 })

/**
 * The references of `skill` whose prompt keywords occur in `prompt` (lower-cased substring). Korean
 * phrases live under `triggers.ko` in routing.json, next to the English `triggers.prompt`.
 */
function routedReferences(prompt, routing, skill) {
  const text = prompt.toLowerCase()
  return new Set(
    routing
      .filter((entry) => entry.skill === skill && entry.reference !== undefined)
      .filter((entry) =>
        [...(entry.triggers.prompt ?? []), ...(entry.triggers.ko ?? [])].some((keyword) =>
          text.includes(keyword.toLowerCase())
        )
      )
      .map((entry) => entry.reference)
  )
}

/** One row per reference: recall over its should-trigger prompts, false injection over near-misses. */
function scoreReferences(fixture, routing) {
  const rows = []
  for (const [reference, cases] of Object.entries(fixture.references ?? {})) {
    const hit = (entry) => routedReferences(entry.prompt, routing, fixture.skill).has(reference)
    const positives = cases.shouldTrigger
    const negatives = cases.nearMiss
    rows.push({
      reference,
      positives: positives.length,
      negatives: negatives.length,
      misses: positives.filter((entry) => !hit(entry)).map((entry) => entry.prompt),
      falseInjections: negatives.filter(hit).map((entry) => entry.prompt),
      known: routing.some((entry) => entry.skill === fixture.skill && entry.reference === reference)
    })
  }
  return rows
}

function problems(rows) {
  const found = []
  for (const row of rows) {
    const recall = (row.positives - row.misses.length) / Math.max(1, row.positives)
    const injection = row.falseInjections.length / Math.max(1, row.negatives)
    if (!row.known) {
      found.push(`${row.reference}: no routing entry`)
    }
    if (row.positives < GATES.minPerKind || row.negatives < GATES.minPerKind) {
      found.push(
        `${row.reference}: needs ${GATES.minPerKind}+ should-trigger and near-miss prompts`
      )
    }
    if (recall < GATES.minRecall) {
      found.push(`${row.reference}: recall ${recall.toFixed(2)} misses ${row.misses.join(' | ')}`)
    }
    if (injection > GATES.maxFalseInjection) {
      found.push(`${row.reference}: injected on ${row.falseInjections.join(' | ')}`)
    }
  }
  return found
}

async function main() {
  const routing = JSON.parse(
    await readFile(path.join(REPO_ROOT, 'resources', 'skills', 'routing.json'), 'utf8')
  )
  const skill = process.argv[2] ?? null
  const failures = []
  for (const fixture of (await loadFixtures(REPO_ROOT)).filter((item) => item.references)) {
    if (skill !== null && fixture.skill !== skill) {
      continue
    }
    const rows = scoreReferences(fixture, routing)
    for (const row of rows) {
      const hits = row.positives - row.misses.length
      const line = `${fixture.skill}/${row.reference}`.padEnd(48)
      process.stdout.write(
        `${line} recall ${hits}/${row.positives}  injected ${row.falseInjections.length}/${row.negatives}\n`
      )
    }
    failures.push(...problems(rows).map((message) => `${fixture.skill}/${message}`))
  }
  if (failures.length > 0) {
    process.stderr.write(`${failures.join('\n')}\n`)
    process.exitCode = 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}

export { GATES, problems, routedReferences, scoreReferences }
