// What a research graph says to people and agents: the short summary (status, chat card, wake-up),
// the final report (E's state brief plus the graph summary) and the task a node's worker gets.
import { buildResearchStateBrief } from './research-state-brief.mjs'
import { PROMPT_MARKERS } from './research-graph-schema.mjs'
import { ageText } from './research-graph-state.mjs'

const STATE_MARK = {
  accepted: '✓',
  repaired: '✓',
  running: '…',
  waiting_person: '?',
  ready: '·',
  pending: '·',
  failed: '✗',
  blocked: '✗',
  cancelled: '–',
  superseded: '–'
}

// The skill a node's worker starts with, by kind (SK: worker prompts name their skill first).
const NODE_SKILL = {
  analysis: 'aster-analysis',
  write: 'aster-writing',
  figure: 'aster-figures',
  audit: 'aster-review',
  verify: 'aster-review'
}

// OMH `dag_run.py` SHARED_MACHINE_LINE (MIT), for every worker with a write scope.
const SHARED_MACHINE_LINE =
  'Other agents share this machine: run only the builds and tests you need at once, and before you stop, ' +
  'stop the background jobs you started and remove the temporary files you created.'

function nodeLine(node) {
  const mark = STATE_MARK[node.state] ?? '·'
  const extra = [
    node.state,
    node.run ? `Run ${node.run}` : null,
    node.stuckSeconds ? `no progress for ${ageText(node.stuckSeconds)}` : null,
    node.reason && ['failed', 'blocked', 'cancelled'].includes(node.state) ? node.reason : null
  ].filter(Boolean)
  return `  ${mark} ${node.id} (${node.kind}${node.human ? ', person' : ''}): ${extra.join(' · ')}`
}

function verdictText(view) {
  const reasons = view.verdictReasons.length ? ` (${view.verdictReasons.join('; ')})` : ''
  return ` · verdict ${view.verdict}${reasons}`
}

/** A few lines: the graph's state, its verdict once it ended, each layer's nodes, the critical path. */
export function graphSummaryText(view) {
  const { counts } = view
  // Why only at the end: a running graph is not verified yet by definition.
  const ended = ['done', 'stopped', 'cancelled'].includes(view.state)
  const lines = [
    `Graph ${view.id} "${view.name}": ${view.state} · ${counts.done}/${counts.total} done` +
      `${counts.running ? ` · ${counts.running} running` : ''}${counts.waitingPerson ? ` · ${counts.waitingPerson} waiting on the person` : ''}` +
      `${counts.failed ? ` · ${counts.failed} failed` : ''}${ended ? verdictText(view) : ''}`
  ]
  const byId = new Map(view.nodes.map((node) => [node.id, node]))
  view.topology.layers.forEach((ids, index) => {
    lines.push(`Layer ${index + 1}:`)
    lines.push(...ids.map((id) => nodeLine(byId.get(id))))
  })
  if (view.topology.criticalPath.length > 1) {
    lines.push(`Critical path: ${view.topology.criticalPath.join(' → ')}`)
  }
  for (const [id, left] of Object.entries(view.repairsLeft)) {
    lines.push(
      left > 0
        ? `Node ${id} failed; ${left} repair${left === 1 ? '' : 's'} left: aster research graph repair ${view.id} --node ${id} [--file nodes.json]`
        : `Node ${id} failed and has no repairs left: tell the person, or cancel the graph.`
    )
  }
  return lines.join('\n')
}

/** The verify nodes' `CRITERION <id>: <status>` lines, newest attempt per node. */
export function graphCriterionLines(view) {
  return view.nodes
    .filter((node) => node.kind === 'verify' && node.criteria)
    .flatMap((node) =>
      Object.entries(node.criteria).map(([id, value]) => {
        const reasons = value?.reasons?.length ? ` — ${value.reasons.join(', ')}` : ''
        return `CRITERION ${id}: ${value?.status ?? value}${reasons}`
      })
    )
}

/** The final report: E's state brief, then the graph summary and its criteria. */
export async function graphReport(project, view, { maxChars = 9000, now = new Date() } = {}) {
  const brief = await buildResearchStateBrief(project, { maxChars, now })
  const criteria = graphCriterionLines(view)
  const markdown = [
    brief.markdown.trimEnd(),
    '',
    `## Research graph ${view.id}`,
    '',
    graphSummaryText(view),
    ...(criteria.length ? ['', ...criteria] : [])
  ].join('\n')
  return { markdown, graph: view, criteria }
}

/**
 * The task a node's worker gets: its skill, the graph it is part of, the node's own prompt, its
 * write scope, the handoffs of the nodes before it and where to write its own. The worker ends its
 * turn when the handoff is written; Aster settles the node and starts what comes next.
 */
export function nodeTask({ graph, node, provider, handoff, inputs, extra = null }) {
  const skill = NODE_SKILL[node.kind]
  const invoke = skill ? `${provider === 'codex' ? '$' : '/'}${skill}\n\n` : ''
  const scope = node.writeScope.length
    ? `You may write only: ${node.writeScope.join(', ')}, and your handoff file. Aster refuses writes elsewhere in the project.`
    : 'You may write only your handoff file.'
  const hasMarkers = PROMPT_MARKERS.some((marker) => node.prompt.includes(marker))
  return [
    `${invoke}You are node ${node.id} of the research graph "${graph.name}" (${graph.id})` +
      `${graph.goal ? `, whose goal is: ${graph.goal}` : ''}. Aster runs the graph; do only this node.`,
    '',
    extra ?? (hasMarkers ? node.prompt : `TASK: ${node.prompt}`),
    '',
    scope,
    ...(inputs.length
      ? [
          '',
          'Read first, the handoffs of the nodes before you:',
          ...inputs.map((item) => `- ${item}`)
        ]
      : []),
    '',
    `When you are done, write ${handoff}. Its first line is \`STATUS: done\`, or \`STATUS: failed — <why>\` ` +
      'when you could not finish. Then list what you made (files, Run ids, claim ids) and what you could not check. ' +
      'Then end your turn. Aster reads that file, settles the node and starts the nodes after it; do not call ' +
      '`graph settle` or `graph ready` yourself, and do not wait for other nodes.',
    ...(node.writeScope.length ? ['', SHARED_MACHINE_LINE] : [])
  ].join('\n')
}

/** `STATUS: done` or `STATUS: failed — why` from a handoff's first lines; null when absent. */
export function handoffStatus(text) {
  const line = text
    .split('\n')
    .slice(0, 5)
    .map((item) => item.trim())
    .find((item) => /^STATUS\s*:/i.test(item))
  if (!line) {
    return null
  }
  const match = /^STATUS\s*:\s*(done|failed|blocked)\b[\s:\u2013\u2014-]*(.*)$/i.exec(line)
  return match ? { status: match[1].toLowerCase(), reason: match[2].trim() || null } : null
}
