import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

const FIXTURE_DIRECTORY = 'config/skill-trigger-evals'
const SPLITS = ['train', 'validation']

async function readFixtureFiles(repoRoot) {
  const directory = path.join(repoRoot, ...FIXTURE_DIRECTORY.split('/'))
  const names = (await readdir(directory)).filter((name) => name.endsWith('.json')).sort()
  const fixtures = []
  for (const name of names) {
    fixtures.push({
      file: `${FIXTURE_DIRECTORY}/${name}`,
      ...JSON.parse(await readFile(path.join(directory, name), 'utf8'))
    })
  }
  return fixtures
}

/** Per-skill description fixtures: `{ skill, invocation, shouldTrigger, nearMiss }`. */
async function loadFixtures(repoRoot) {
  return (await readFixtureFiles(repoRoot)).filter((fixture) => fixture.reference === undefined)
}

/**
 * Per-reference router fixtures, either a file of their own
 * (`{ skill, reference, shouldTrigger, nearMiss, actions? }`, e.g. `aster-writing--intro.json`) or
 * a `references: { <name>: { shouldTrigger, nearMiss, actions? } }` map inside a skill's fixture.
 * An action is `{ tool: "Bash", command }` or `{ tool: "Read" | "Edit" | "Write", path }`.
 */
async function loadReferenceFixtures(repoRoot) {
  const fixtures = []
  for (const fixture of await readFixtureFiles(repoRoot)) {
    if (typeof fixture.reference === 'string') {
      fixtures.push({ actions: [], shouldTrigger: [], nearMiss: [], ...fixture })
    }
    for (const [reference, cases] of Object.entries(fixture.references ?? {})) {
      fixtures.push({
        file: fixture.file,
        skill: fixture.skill,
        reference,
        actions: cases.actions ?? [],
        shouldTrigger: cases.shouldTrigger ?? [],
        nearMiss: cases.nearMiss ?? []
      })
    }
  }
  return fixtures
}

/** The fixture's prompts as `{ prompt, split, shouldTrigger }`, limited to one split when asked. */
function fixtureCases(fixture, split = 'all') {
  const cases = [
    ...fixture.shouldTrigger.map((entry) => ({ ...entry, shouldTrigger: true })),
    ...fixture.nearMiss.map((entry) => ({ ...entry, shouldTrigger: false }))
  ]
  return split === 'all' ? cases : cases.filter((entry) => entry.split === split)
}

/** Skills whose prompt keywords occur in `prompt`; the deterministic stand-in for a model's choice. */
function routedSkills(prompt, routing) {
  const text = prompt.toLowerCase()
  return new Set(
    routing
      .filter((entry) =>
        [...(entry.triggers.prompt ?? []), ...(entry.triggers.ko ?? [])].some((keyword) =>
          text.includes(keyword)
        )
      )
      .map((entry) => entry.skill)
  )
}

/**
 * The listing a model sees when it picks skills: name and description only, the part the
 * descriptions must carry. User-invoked skills are left out because the agent never routes to them.
 */
function buildSelectionPrompt(skills, userPrompt) {
  return [
    'You choose which skills an agent should load before it answers. Skills:',
    ...skills.map((skill) => `- ${skill.name}: ${skill.description}`),
    '',
    `User message: ${JSON.stringify(userPrompt)}`,
    '',
    'Reply with one JSON object and nothing else: {"skills": ["<name>", ...]}. Use [] when no skill applies.'
  ].join('\n')
}

function parseSelection(output) {
  const match = /\{[\s\S]*\}/.exec(output)
  if (!match) {
    return null
  }
  try {
    const parsed = JSON.parse(match[0])
    return Array.isArray(parsed.skills) ? new Set(parsed.skills.map(String)) : null
  } catch {
    return null
  }
}

/**
 * Scores one skill: recall over its should-trigger prompts and false positives over its near-miss
 * prompts, given `choose(prompt) -> Set of skill names`.
 */
async function scoreSkill(fixture, choose, split = 'all') {
  const cases = fixtureCases(fixture, split)
  const misses = []
  const falsePositives = []
  let hits = 0
  let positives = 0
  let negatives = 0
  for (const entry of cases) {
    const chosen = await choose(entry.prompt)
    const picked = chosen?.has(fixture.skill) ?? false
    if (entry.shouldTrigger) {
      positives += 1
      if (picked) {
        hits += 1
      } else {
        misses.push(entry.prompt)
      }
    } else {
      negatives += 1
      if (picked) {
        falsePositives.push(entry.prompt)
      }
    }
  }
  return { skill: fixture.skill, positives, hits, negatives, falsePositives, misses }
}

export {
  FIXTURE_DIRECTORY,
  SPLITS,
  buildSelectionPrompt,
  fixtureCases,
  loadFixtures,
  loadReferenceFixtures,
  parseSelection,
  routedSkills,
  scoreSkill
}
