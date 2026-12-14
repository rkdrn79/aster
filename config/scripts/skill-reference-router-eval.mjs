// Router eval per reference (spec 7.3, no model): the hook runtime's own router, bundled from
// src/cli/agent-hooks/skill-routing, scored on config/skill-trigger-evals reference fixtures.
//   actions        every scripted tool call must put the reference first        gate 100%
//   prompt recall  should-trigger prompts that deliver it (body or pointer)      gate 90%
//   false body     near-miss prompts that inject its body                        gate at most 5%
//   small talk     greetings and thanks that must load nothing                   gate 100%
import { build } from 'esbuild'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROUTER_ENTRY = 'src/cli/agent-hooks/skill-routing/reference-router.ts'
const PARSER_ENTRY = 'src/cli/agent-hooks/hook-data.ts'
const HANDLER_ENTRY = 'src/cli/agent-hooks/handlers/skill-references.ts'

export const ROUTER_GATES = Object.freeze({
  actionRecall: 1,
  promptRecall: 0.9,
  falseBodyRate: 0.05,
  smallTalkStandDown: 1
})

/** Messages no reference may answer, in both languages; ported in spirit from OMH's negatives. */
export const SMALL_TALK_PROMPTS = [
  'thanks!',
  'thank you, that looks good',
  'ok',
  'hi there',
  'good morning',
  'sounds good',
  '고마워',
  '감사합니다',
  'ㅇㅋ',
  '좋아 좋아',
  '수고했어',
  '안녕'
]

/** The router and the routing parser as one ES module, loaded from a temp folder. */
export async function loadRouter(repoRoot) {
  const directory = await mkdtemp(path.join(tmpdir(), 'aster-router-eval-'))
  try {
    const entry = path.join(directory, 'entry.ts')
    await writeFile(
      entry,
      [
        `export * from ${JSON.stringify(path.join(repoRoot, ROUTER_ENTRY))}`,
        `export { parseRouting } from ${JSON.stringify(path.join(repoRoot, PARSER_ENTRY))}`,
        `export { toolAction } from ${JSON.stringify(path.join(repoRoot, HANDLER_ENTRY))}`,
        ''
      ].join('\n')
    )
    const output = path.join(directory, 'router.mjs')
    await build({
      entryPoints: [entry],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: output,
      logLevel: 'silent'
    })
    return await import(pathToFileURL(output).href)
  } finally {
    // Why after import: the module is in memory once loaded.
    setTimeout(() => void rm(directory, { recursive: true, force: true }), 0)
  }
}

/** A scripted action as the PostToolUse input Claude sends, so the eval takes the hook's path. */
function hookInput(action, cwd = '/work/project') {
  return {
    hook_event_name: 'PostToolUse',
    tool_name: action.tool,
    tool_input: action.tool === 'Bash' ? { command: action.command } : { file_path: action.path },
    cwd
  }
}

/** Scores every reference fixture against routing.json with the real router. */
export async function evaluateReferenceRouting(repoRoot, fixtures, routingJson) {
  const router = await loadRouter(repoRoot)
  const routing = router.parseRouting(routingJson)
  const results = []
  for (const fixture of fixtures) {
    const key = `${fixture.skill}#${fixture.reference}`
    const result = {
      key,
      actions: { total: 0, hits: 0, misses: [] },
      prompts: { total: 0, hits: 0, bodies: 0, misses: [] },
      nearMiss: { total: 0, bodies: 0, pointers: 0, falseBodies: [] }
    }
    for (const action of fixture.actions ?? []) {
      const toolCall = router.toolAction(hookInput(action))
      const ranked = toolCall ? router.routeAction(routing, toolCall) : []
      result.actions.total += 1
      if (ranked[0]?.key === key) {
        result.actions.hits += 1
      } else {
        result.actions.misses.push(action.command ?? action.path)
      }
    }
    for (const entry of fixture.shouldTrigger ?? []) {
      const route = router.routePrompt(routing, entry.prompt)
      const delivered = route.candidates.slice(0, 3)
      const found = delivered.find((candidate) => candidate.key === key)
      result.prompts.total += 1
      if (found) {
        result.prompts.hits += 1
        if (found === delivered[0] && found.confidence === 'high') {
          result.prompts.bodies += 1
        }
      } else {
        result.prompts.misses.push(entry.prompt)
      }
    }
    for (const entry of fixture.nearMiss ?? []) {
      const route = router.routePrompt(routing, entry.prompt)
      const first = route.candidates[0]
      result.nearMiss.total += 1
      if (first?.key === key && first.confidence === 'high') {
        result.nearMiss.bodies += 1
        result.nearMiss.falseBodies.push(entry.prompt)
      } else if (route.candidates.slice(0, 3).some((candidate) => candidate.key === key)) {
        result.nearMiss.pointers += 1
      }
    }
    results.push(result)
  }
  const smallTalk = SMALL_TALK_PROMPTS.map((prompt) => ({
    prompt,
    standDown: router.routePrompt(routing, prompt).standDown
  }))
  return { results, smallTalk }
}

export function summarizeReferenceRouting({ results, smallTalk }) {
  const sum = (pick) => results.reduce((total, result) => total + pick(result), 0)
  const rate = (hits, total) => (total === 0 ? 1 : hits / total)
  const summary = {
    actionRecall: rate(
      sum((result) => result.actions.hits),
      sum((result) => result.actions.total)
    ),
    promptRecall: rate(
      sum((result) => result.prompts.hits),
      sum((result) => result.prompts.total)
    ),
    falseBodyRate:
      1 -
      rate(
        sum((result) => result.nearMiss.total - result.nearMiss.bodies),
        sum((result) => result.nearMiss.total)
      ),
    smallTalkStandDown: rate(smallTalk.filter((entry) => entry.standDown).length, smallTalk.length)
  }
  const passed =
    summary.actionRecall >= ROUTER_GATES.actionRecall &&
    summary.promptRecall >= ROUTER_GATES.promptRecall &&
    summary.falseBodyRate <= ROUTER_GATES.falseBodyRate &&
    summary.smallTalkStandDown >= ROUTER_GATES.smallTalkStandDown
  return { ...summary, passed }
}

export async function readRoutingJson(repoRoot) {
  return JSON.parse(
    await readFile(path.join(repoRoot, 'resources', 'skills', 'routing.json'), 'utf8')
  )
}
