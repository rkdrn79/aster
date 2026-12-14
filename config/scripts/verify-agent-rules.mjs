import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import {
  readAgentRulesSource,
  rulesJsonPath,
  staleGeneratedFiles
} from './generate-agent-rules.mjs'
import { isDirectInvocation } from './script-entry-detection.mjs'
import {
  ruleMatches,
  validateAgentRules
} from '../../src/research-harness/research-agent-rules.mjs'

// Why a bound: a pattern that backtracks badly would stall every hook call that evaluates it.
const SLOWEST_MATCH_MS = 50
const PROBE_REPEATS = 2000

function eventOf(rule, fixture) {
  return { when: rule.when, ...fixture }
}

/** A pathological command for the backtracking probe: long, full of delimiters and options. */
function probeEvent(rule) {
  if (rule.when !== 'run') {
    return null
  }
  const filler = 'srun --gres=gpu:1 -n 4 nohup env A=1 time exec '.repeat(PROBE_REPEATS / 20)
  return { when: 'run', command: `${filler}; python ${'-u '.repeat(200)}x.py` }
}

/**
 * Runs every fixture against its rule: `bad` events must match, `ok` events must not, and no
 * match may be slow. Returns the problems and one line per rule.
 */
export function checkFixtures(rules, fixtures) {
  const problems = []
  const lines = []
  for (const group of fixtures) {
    const rule = rules.find((item) => item.id === group.id)
    if (!rule) {
      problems.push(`${group.id}: missing from the rules`)
      continue
    }
    let slowest = 0
    const timed = (event) => {
      const started = performance.now()
      const matched = ruleMatches(rule, event)
      slowest = Math.max(slowest, performance.now() - started)
      return matched
    }
    for (const fixture of group.bad) {
      if (!timed(eventOf(rule, fixture))) {
        problems.push(`${rule.id}: should match, but does not: ${JSON.stringify(fixture)}`)
      }
    }
    for (const fixture of group.ok) {
      if (timed(eventOf(rule, fixture))) {
        problems.push(`${rule.id}: should not match, but does: ${JSON.stringify(fixture)}`)
      }
    }
    const probe = probeEvent(rule)
    if (probe) {
      timed(probe)
    }
    if (slowest > SLOWEST_MATCH_MS) {
      problems.push(`${rule.id}: a match took ${slowest.toFixed(1)} ms (limit ${SLOWEST_MATCH_MS})`)
    }
    lines.push(
      `${rule.id}  ${rule.when}  ${rule.level}  ${group.bad.length} bad / ${group.ok.length} ok  slowest ${slowest.toFixed(1)} ms`
    )
  }
  return { problems, lines }
}

/** Checks the generated files against the source and every fixture against the shipped rules. */
export function verifyAgentRules() {
  const problems = []
  const stale = staleGeneratedFiles()
  if (stale.length > 0) {
    problems.push(
      `Generated files are stale: ${stale.join(', ')}. Run node config/scripts/generate-agent-rules.mjs`
    )
  }
  const { rules, fixtures } = readAgentRulesSource()
  let shipped = rules
  try {
    shipped = JSON.parse(readFileSync(rulesJsonPath, 'utf8'))
  } catch (error) {
    problems.push(`Cannot read resources/agent-rules.json: ${error.message}`)
  }
  problems.push(...validateAgentRules(shipped))
  const checked = checkFixtures(shipped, fixtures)
  return { problems: [...problems, ...checked.problems], lines: checked.lines }
}

if (isDirectInvocation(import.meta.url, process.argv[1])) {
  const { problems, lines } = verifyAgentRules()
  console.log(lines.join('\n'))
  if (problems.length > 0) {
    console.error(`Agent rules are not valid:\n- ${problems.join('\n- ')}`)
    process.exitCode = 1
  }
}
