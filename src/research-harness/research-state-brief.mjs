import { mkdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { readCatalogView, resolveProjectRoot, withCatalogSnapshot } from './research-catalog.mjs'
import { writeJsonAtomically } from './research-file-transactions.mjs'
import { layoutRelativePaths, localStatePaths } from './research-layout.mjs'
import { activeExperimentSlugs, recallBriefLines, recallMemory } from './research-memory-recall.mjs'
import { MAX_NOTE_CHARS, readStateNotes, STATE_NOTE_SECTIONS } from './research-state-notes.mjs'
import {
  clipped,
  oneLine,
  projectWatches,
  readClaims,
  readDecisions,
  readExperiments,
  tableCell,
  timeKey
} from './research-state-records.mjs'
import { lastUserRequestFromTranscript } from './research-state-transcript.mjs'
import { evidenceLabel } from './research-evidence-stages.mjs'
import { timeBudget } from './research-time-budget.mjs'

export { STATE_NOTE_SECTIONS, readStateNotes, writeStateNote } from './research-state-notes.mjs'
export { lastUserRequestFromTranscript } from './research-state-transcript.mjs'
export { researchStateChanges, researchStateFingerprint } from './research-state-fingerprint.mjs'

export const DEFAULT_STATE_BRIEF_MAX_CHARS = 9000
/** Wall time the brief may take: hooks wait on it before the agent's turn goes on. */
export const DEFAULT_STATE_BRIEF_TIME_BUDGET_MS = 2000
const MAX_BRIEF_WATCHES = 20
const MIN_STATE_BRIEF_MAX_CHARS = 1500
const REQUEST_CHARS = 1500
const NOTE_CHARS_WHEN_SQUEEZED = 600
const MEMORY_SHARE_DIVISOR = 10
const FULL_BRIEF_POINTER =
  'Full state: `aster research state brief --json`; one Run: `aster research status --run <experiment>/<run>`.'

// The UNVERIFIED form follows Hermes' EPISTEMIC_STANCE_RULE (MIT, © 2025 Nous Research).
export const ASSUMPTION_NOTE_FORM = 'UNVERIFIED: <claim> — <basis>; check: <command>'

const NOTE_TITLES = {
  goal: 'Goal and phase',
  assumptions: 'Assumptions to verify',
  'dead-ends': 'Dead ends',
  'open-questions': 'Open questions',
  'next-step': 'Next step'
}

function runLine(run) {
  const exit = run.exitCode === null || run.exitCode === undefined ? '' : ` (exit ${run.exitCode})`
  const job = run.job ? ` · ${run.job.scheduler} ${run.job.jobId}` : ''
  const name = run.name && run.name !== run.id ? ` "${oneLine(run.name, 60)}"` : ''
  // The stage is what the records prove, never what the agent said (plan 4.6-1).
  return `${run.id}${name} ${run.state}${exit}${job} · ${evidenceLabel('Run', run.stage)}`
}

/** One list item per Run group, so the oldest finished Runs go first when the brief is trimmed. */
function stateCountText(states) {
  return Object.entries(states)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .map(([state, count]) => `${count} ${state}`)
    .join(' · ')
}

function experimentItems(experiments) {
  const items = []
  for (const experiment of experiments) {
    const count = experiment.runCount ?? experiment.runs.length
    const counts = experiment.runsLeftOut > 0 ? `: ${stateCountText(experiment.states)}` : ''
    const header = `- **${experiment.name}** (\`${experiment.slug}\`, ${experiment.status}, ${count} Run${
      count === 1 ? '' : 's'
    }${counts})${experiment.question ? `: ${experiment.question}` : ''}`
    items.push({ section: 'experiments', group: experiment.slug, header: true, text: header })
    for (const run of experiment.runs) {
      items.push({
        section: 'experiments',
        group: experiment.slug,
        text: `  - ${runLine(run)}`,
        at: timeKey(run.finishedAt ?? run.startedAt),
        pinned: run.state === 'running'
      })
    }
  }
  return items
}

function noteText(notes, name, squeeze) {
  const text = notes.sections[name]?.text
  return text ? clipped(text, squeeze ? NOTE_CHARS_WHEN_SQUEEZED : MAX_NOTE_CHARS) : null
}

function renderBrief(data, dropped, squeeze) {
  const lines = ['# Aster state brief', '']
  lines.push(
    `Project: ${data.projectName} · ${data.generatedAt.slice(0, 16).replace('T', ' ')} UTC · records in \`${data.layoutRoot}/\``
  )
  lines.push(FULL_BRIEF_POINTER)
  const omittedNote = (count) =>
    count > 0
      ? [`- … ${count} older item${count === 1 ? '' : 's'} left out (see the full state above)`]
      : []

  const notes = data.notes
  const goal = notes ? noteText(notes, 'goal', squeeze) : null
  if (goal) {
    lines.push('', `## ${NOTE_TITLES.goal}`, goal)
  }

  if (data.lastUserRequest) {
    const request = clipped(data.lastUserRequest.text, squeeze ? 600 : REQUEST_CHARS)
    lines.push('', '## Last user request', ...request.split('\n').map((line) => `> ${line}`))
  }

  lines.push('', '## Experiments and Runs')
  const shownExperiments = data.items.filter(
    (item) => item.section === 'experiments' && !dropped.has(item)
  )
  if (!data.experiments.length) {
    lines.push(
      data.truncated.includes('Runs') || data.truncated.includes('the catalog')
        ? '- Not read in time (`aster research run list`).'
        : '- No Experiments recorded yet.'
    )
  }
  const droppedByGroup = new Map()
  for (const item of dropped) {
    if (item.section === 'experiments') {
      droppedByGroup.set(item.group, (droppedByGroup.get(item.group) ?? 0) + 1)
    }
  }
  const notListed = new Map(data.experiments.map((item) => [item.slug, item.runsLeftOut ?? 0]))
  for (const item of shownExperiments) {
    lines.push(item.text)
    const count = item.header
      ? (droppedByGroup.get(item.group) ?? 0) + notListed.get(item.group)
      : 0
    if (count) {
      lines.push(
        `  - … ${count} older Run${count === 1 ? '' : 's'} left out${
          notListed.get(item.group)
            ? ` (all: \`aster research run list --experiment ${item.group}\`)`
            : ''
        }`
      )
    }
  }

  lines.push('', '## Running jobs and watches')
  const running = data.runningJobs
  if (!running.length && !data.watches?.length) {
    lines.push('- Nothing running.')
  }
  for (const run of running) {
    lines.push(
      `- ${run.ref} ${run.state}${run.startedAt ? ` since ${run.startedAt}` : ''}${
        run.job
          ? ` · ${run.job.scheduler} job ${run.job.jobId}${run.job.host ? ` on ${run.job.host}` : ''}`
          : ''
      }${run.recordedOn ? ` · recorded on ${run.recordedOn}` : ''}`
    )
  }
  for (const watch of (data.watches ?? []).slice(0, MAX_BRIEF_WATCHES)) {
    lines.push(
      `- watch ${watch.id}: ${watch.target} (${watch.host}) on ${watch.conditions.join(', ')}${
        watch.owner ? ` · wakes ${watch.owner}` : ''
      }`
    )
  }
  if ((data.watches?.length ?? 0) > MAX_BRIEF_WATCHES) {
    lines.push(
      `- … ${data.watches.length - MAX_BRIEF_WATCHES} more watches (\`aster research watch list\`)`
    )
  }
  if (data.watches === null) {
    lines.push('- Watches: not readable from here (`aster research watch list`).')
  }

  lines.push('', '## Claims')
  const claimItems = data.items.filter((item) => item.section === 'claims')
  if (!data.claims) {
    lines.push('- Not read in time (`aster research claim audit`).')
  } else if (!claimItems.length) {
    lines.push(data.claims.exists ? '- No claims yet.' : '- No claims ledger yet.')
  } else {
    lines.push('| id | value | source | status | stage |', '| --- | --- | --- | --- | --- |')
    for (const item of claimItems) {
      if (!dropped.has(item)) {
        lines.push(item.text)
      }
    }
    const count = claimItems.filter((item) => dropped.has(item)).length
    if (count) {
      lines.push(`… ${count} older claim${count === 1 ? '' : 's'} left out`)
    }
  }

  lines.push('', '## Recent decisions')
  const decisionItems = data.items.filter((item) => item.section === 'decisions')
  if (!decisionItems.length) {
    lines.push('- None recorded.')
  }
  for (const item of decisionItems) {
    if (!dropped.has(item)) {
      lines.push(item.text)
    }
  }
  lines.push(...omittedNote(decisionItems.filter((item) => dropped.has(item)).length))

  if (data.memoryLines) {
    lines.push('', '## Memory', ...data.memoryLines)
  }

  if (data.openPanels?.length) {
    lines.push('', '## Open panels', ...data.openPanels.map((panel) => `- ${oneLine(panel, 120)}`))
  }

  if (data.truncated.length) {
    lines.push(
      '',
      `Truncated: the brief stopped at its ${data.timeBudgetMs} ms budget before reading ${data.truncated.join(', ')}; read those directly (\`aster research run list\`, \`aster research claim audit\`).`
    )
  }

  if (notes) {
    const missing = []
    for (const name of STATE_NOTE_SECTIONS.filter((section) => section !== 'goal')) {
      const text = noteText(notes, name, squeeze)
      if (text) {
        lines.push('', `## ${NOTE_TITLES[name]}`, text)
      } else {
        missing.push(name)
      }
    }
    if (!goal) {
      missing.unshift('goal')
    }
    if (missing.length) {
      lines.push(
        '',
        `Not filled yet: ${missing.join(', ')}. Fill with \`aster research state note --section <name> --text …\`${
          missing.includes('assumptions')
            ? `; one assumption per line as \`${ASSUMPTION_NOTE_FORM}\``
            : ''
        }.`
      )
    }
  }
  return `${lines.join('\n')}\n`
}

function fitted(data, maxChars) {
  const droppable = data.items
    .filter((item) => !item.header && !item.pinned)
    .sort((left, right) => (left.at ?? 0) - (right.at ?? 0))
  const render = (count, squeeze = false) =>
    renderBrief(data, new Set(droppable.slice(0, count)), squeeze)
  let markdown = render(0)
  if (markdown.length <= maxChars) {
    return { markdown, dropped: 0, squeezed: false, clipped: false }
  }
  // Fewest oldest items whose removal fits; rendering is monotone in the count.
  let low = 1
  let high = droppable.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (render(middle).length <= maxChars) {
      high = middle
    } else {
      low = middle + 1
    }
  }
  markdown = render(low)
  if (markdown.length <= maxChars) {
    return { markdown, dropped: low, squeezed: false, clipped: false }
  }
  markdown = render(droppable.length, true)
  if (markdown.length <= maxChars) {
    return { markdown, dropped: droppable.length, squeezed: true, clipped: false }
  }
  const tail = `\n… brief cut at ${maxChars} characters. ${FULL_BRIEF_POINTER}\n`
  return {
    markdown: `${markdown.slice(0, Math.max(0, maxChars - tail.length))}${tail}`,
    dropped: droppable.length,
    squeezed: true,
    clipped: true
  }
}

/** Reviewed memory in a tenth of the brief's characters (900 tokens at the default size), never failing the brief. */
async function readMemoryPack(project, { experiments, lastUserRequest, maxChars, now }) {
  try {
    return await recallMemory(project, {
      budget: Math.min(900, Math.floor(maxChars / MEMORY_SHARE_DIVISOR)),
      query: lastUserRequest?.text ?? '',
      activeExperiments: activeExperimentSlugs(experiments),
      now
    })
  } catch {
    return null
  }
}

/**
 * The project's state for a fresh agent session: Experiments and Runs, what runs and who waits on
 * it, claims, recent decisions and the last request, from the records; the agent's own notes from
 * the sidecar. Trimmed to `maxChars`, oldest items first.
 */
export function buildResearchStateBrief(projectPath, options = {}) {
  return withCatalogSnapshot(() => briefOf(projectPath, options))
}

async function briefOf(projectPath, options) {
  const project = await realpath(projectPath)
  const timeBudgetMs = Number.isFinite(options.timeBudgetMs)
    ? Math.max(0, Math.floor(options.timeBudgetMs))
    : DEFAULT_STATE_BRIEF_TIME_BUDGET_MS
  // Why a budget: hooks wait on this before the agent goes on; past it, the brief says what it
  // left out instead of reading on (each step is bounded, so this is the backstop).
  const budget = timeBudget(timeBudgetMs)
  const catalog = await budget.step('the catalog', () => readCatalogView(project), {})
  const maxChars = Math.max(
    MIN_STATE_BRIEF_MAX_CHARS,
    Number.isFinite(options.maxChars) ? Math.floor(options.maxChars) : DEFAULT_STATE_BRIEF_MAX_CHARS
  )
  const includeNotes = options.notes !== false
  const experiments = await budget.step('Runs', () => readExperiments(project, catalog), [])
  const claims = await budget.step('claims', () => readClaims(project), null)
  const decisions = await budget.step('decisions', () => readDecisions(project, experiments), [])
  const notes = includeNotes
    ? await budget.step('notes', () => readStateNotes(project), null)
    : null
  const lastUserRequest =
    typeof options.lastUserRequest === 'string' && options.lastUserRequest.trim()
      ? { text: options.lastUserRequest.trim(), source: 'chat' }
      : options.sessionId
        ? await budget.step(
            'the last request',
            () => lastUserRequestFromTranscript(options.sessionId, { env: options.env }),
            null
          )
        : null
  const runningJobs = experiments
    .flatMap((experiment) => experiment.runs)
    .filter((run) => run.state === 'running')
  const watches = projectWatches(project, options.watches)
  const now = options.now ?? new Date()
  const generatedAt = now.toISOString()
  const memory =
    options.memory === false
      ? null
      : await budget.step(
          'memory',
          () => readMemoryPack(project, { experiments, lastUserRequest, maxChars, now }),
          null
        )
  const memoryLines = memory ? recallBriefLines(memory) : null
  const items = [
    ...experimentItems(experiments),
    ...(claims?.rows ?? []).map((claim) => ({
      section: 'claims',
      text: `| ${tableCell(claim.id)} | ${tableCell(claim.value ?? '')} | ${tableCell(
        claim.source ?? ''
      )} | ${tableCell(claim.status)} | ${tableCell(claim.stage ?? 'proposed')} |`,
      at: timeKey(claim.createdAt) || claim.order
    })),
    ...decisions.map((decision) => ({
      section: 'decisions',
      text: `- ${decision.at ? decision.at.slice(0, 16).replace('T', ' ') : '?'} ${decision.experiment} ${decision.kind} ${decision.id}: ${decision.text}`,
      at: timeKey(decision.at)
    }))
  ]
  const data = {
    projectName: catalog.name || catalog.title || path.basename(project),
    layoutRoot: layoutRelativePaths(project).root,
    generatedAt,
    experiments,
    runningJobs,
    watches,
    claims,
    lastUserRequest,
    notes,
    memoryLines,
    openPanels: Array.isArray(options.openPanels) ? options.openPanels.map(String) : null,
    truncated: budget.skipped,
    timeBudgetMs,
    items
  }
  const fit = fitted(data, maxChars)
  return {
    markdown: fit.markdown,
    json: {
      schemaVersion: 1,
      project,
      projectName: data.projectName,
      generatedAt,
      maxChars,
      chars: fit.markdown.length,
      codeFactsOnly: !includeNotes,
      trimmed: {
        olderItemsLeftOut: fit.dropped,
        notesShortened: fit.squeezed,
        cut: fit.clipped,
        // What the time budget left unread; the Markdown names it too.
        timeBudgetMs,
        unread: budget.skipped
      },
      // `runs`: the running and latest Runs (BRIEF_RUNS_PER_EXPERIMENT); counts cover them all.
      experiments: experiments.map((experiment) => ({
        slug: experiment.slug,
        name: experiment.name,
        status: experiment.status,
        runCount: experiment.runCount,
        states: experiment.states,
        runsLeftOut: experiment.runsLeftOut,
        runs: experiment.runs
      })),
      runningJobs,
      watches,
      claims: claims
        ? { exists: claims.exists, summary: claims.summary, rows: claims.rows }
        : { exists: null, summary: null, rows: [] },
      decisions,
      lastUserRequest,
      notes: notes?.sections ?? null,
      memory: memoryLines
        ? {
            tokens: memory.tokens,
            budget: memory.budget,
            ids: memory.items.map((item) => item.id),
            omitted: memory.omitted.map((item) => item.id),
            waiting: memory.pending + memory.deferred
          }
        : null,
      openPanels: data.openPanels
    }
  }
}

/** Writes the brief's latest copy into the project's git-ignored local state folder. */
export async function writeResearchStateBrief(projectPath, brief) {
  const project = await realpath(projectPath)
  const paths = localStatePaths(project)
  await mkdir(path.dirname(paths.stateBrief), { recursive: true })
  await writeFile(paths.stateBrief, brief.markdown, 'utf8')
  await writeJsonAtomically(paths.stateBriefJson, brief.json)
  const relative = (target) => path.relative(project, target).split(path.sep).join('/')
  return {
    path: paths.stateBrief,
    markdown: relative(paths.stateBrief),
    json: relative(paths.stateBriefJson)
  }
}

/** The research project holding `directory` (it or an ancestor with project.json), or null. */
export async function researchStateProjectRoot(directory) {
  if (typeof directory !== 'string' || !directory) {
    return null
  }
  const project = await resolveProjectRoot(undefined, directory)
  return (await readCatalogView(project).then(
    () => true,
    () => false
  ))
    ? project
    : null
}
