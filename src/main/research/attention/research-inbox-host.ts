import { listGraphs } from '../../../research-harness/research-graph-records.mjs'
import { graphView } from '../../../research-harness/research-graph-state.mjs'
import {
  researchInboxRefSchemas,
  type ResearchInboxItem
} from '../../../shared/research/research-inbox'
import { heldJobAsListed } from '../../../shared/research/research-gpu-budget'
import { researchRunManifestSchema } from '../../../shared/research/research-run-manifest'
import {
  isResearchJobWatch,
  type ResearchWatch,
  type ResearchWatchEvent
} from '../../../shared/research/research-run-watch'
import { isDescendantOrEqual } from '../../ipc/filesystem-path-containment'
import {
  RESEARCH_PROJECT_JSON_MAX_BYTES,
  readResearchProjectCatalog,
  researchProjectRunFiles
} from '../research-project-catalog-read'
import {
  parseResearchProjectFile,
  readResearchProjectJson,
  type ResearchProjectRoot
} from '../research-project-files'
import type { ResearchAttentionSignalEntry } from './research-attention-state'
import { graphNodeAsBound } from './research-decision-binding'
import { buildResearchInboxItem, type ResearchInboxTarget } from './research-inbox-items'

// What waits on the person outside the project's records: the host's graphs, its watches, Runs
// the desktop carried while it is away, and signal-only items (escalations, held jobs).

const DAY_MS = 24 * 60 * 60_000
/** A delivery problem older than this is history; the watch list still shows it. */
const WATCH_PROBLEM_WINDOW_MS = 7 * DAY_MS
const WATCH_PROBLEM_STATES = new Set(['failed', 'expired', 'no-owner', 'held'])
/** Newest Runs per Experiment checked for a desktop-carried Run; older ones ended long ago. */
const RECENT_RUNS = 20

export async function graphInboxItems(
  project: string,
  target: ResearchInboxTarget,
  now: Date
): Promise<ResearchInboxItem[]> {
  const items: ResearchInboxItem[] = []
  for (const record of (await listGraphs(project)).graphs) {
    if (record.cancelledAt) {
      continue
    }
    const view = graphView(record, now)
    for (const node of view.nodes) {
      const key = `${view.id}/${node.id}`
      const title = node.label ?? (node.human ? node.prompt : node.id)
      const item =
        node.state === 'waiting_person'
          ? buildResearchInboxItem('graph-node', target, {
              key,
              ref: { graph: view.id, node: node.id },
              title,
              at: node.startedAt ?? view.updatedAt,
              record: graphNodeAsBound(node)
            })
          : node.stuckSeconds !== null
            ? buildResearchInboxItem('graph-stuck', target, {
                key,
                ref: { graph: view.id, node: node.id, stuckSeconds: node.stuckSeconds },
                title,
                at: node.startedAt ?? view.updatedAt,
                record: graphNodeAsBound(node)
              })
            : null
      if (item) {
        items.push(item)
      }
    }
  }
  return items
}

function watchRun(watch: ResearchWatch): { project: string | null; run: string | null } {
  if (isResearchJobWatch(watch)) {
    return { project: watch.job.workDir, run: null }
  }
  return {
    project: watch.run.projectPath,
    run: `${watch.run.experiment}/${watch.run.runId}`
  }
}

/** Wake-ups that never reached their agent (failed, given up, no chat, held while away). */
export function watchInboxItems(
  watches: readonly ResearchWatch[],
  roots: readonly string[],
  target: ResearchInboxTarget,
  now: Date
): ResearchInboxItem[] {
  const items: ResearchInboxItem[] = []
  for (const watch of watches) {
    const { project, run } = watchRun(watch)
    if (!project || !roots.some((root) => isDescendantOrEqual(project, root))) {
      continue
    }
    const problems = watch.fired.filter(
      (event: ResearchWatchEvent) =>
        WATCH_PROBLEM_STATES.has(event.delivery.state) &&
        now.getTime() - Date.parse(event.firedAt) < WATCH_PROBLEM_WINDOW_MS
    )
    const latest = problems.at(-1)
    if (!latest) {
      continue
    }
    const item = buildResearchInboxItem('watch-failure', target, {
      key: watch.id,
      ref: { watch: watch.id, run },
      title: run
        ? `A watch on ${run} could not wake its agent`
        : 'A job watch could not wake its agent',
      at: latest.delivery.lastAttemptAt ?? latest.firedAt,
      record: {
        watch: watch.id,
        events: problems.map((event) => ({
          condition: event.condition,
          firedAt: event.firedAt,
          state: event.delivery.state
        }))
      }
    })
    if (item) {
      items.push(item)
    }
  }
  return items
}

/**
 * Runs the desktop sent to another server and still copies back (docs/ASTER-MAC-OFF.md D6): with
 * no desktop attached, their results wait for it, which the person and the agent should know.
 */
export async function pausedRemoteRunItems(
  root: ResearchProjectRoot,
  target: ResearchInboxTarget
): Promise<ResearchInboxItem[]> {
  const catalog = await readResearchProjectCatalog(root)
  if (catalog.file.status !== 'present') {
    return []
  }
  const items: ResearchInboxItem[] = []
  for (const experiment of catalog.file.value.experiments) {
    for (const entry of experiment.runs.slice(-RECENT_RUNS)) {
      const files = researchProjectRunFiles(root, experiment.slug, entry.id, entry)
      const manifest = parseResearchProjectFile(
        await readResearchProjectJson(root, files.manifest, RESEARCH_PROJECT_JSON_MAX_BYTES),
        researchRunManifestSchema,
        'run.json'
      )
      const value = manifest.status === 'present' ? manifest.value : null
      const remote = value?.remote
      const ended = ['succeeded', 'failed', 'cancelled'].includes(value?.execution?.state ?? '')
      if (!remote || remote.route === 'relay' || ended) {
        continue
      }
      const run = `${experiment.slug}/${entry.id}`
      const item = buildResearchInboxItem('remote-run-paused', target, {
        key: run,
        ref: { run, server: remote.server },
        title: `${run} on ${remote.server}: results return when your desktop reconnects`,
        at: value?.execution?.observedAt ?? '',
        record: { run, server: remote.server }
      })
      if (item) {
        items.push(item)
      }
    }
  }
  return items
}

function signalItem(
  signal: ResearchAttentionSignalEntry,
  target: ResearchInboxTarget
): ResearchInboxItem | null {
  const common = {
    key: signal.key,
    title: signal.title,
    at: signal.at,
    record: { ref: signal.ref, title: signal.title }
  }
  if (signal.kind === 'escalation') {
    const ref = researchInboxRefSchemas.escalation.safeParse(signal.ref)
    return ref.success
      ? buildResearchInboxItem('escalation', target, { ...common, ref: ref.data })
      : null
  }
  const ref = researchInboxRefSchemas['held-job'].safeParse(signal.ref)
  // Why this record, not the signal: a release checks the hash of the job's `heldJobs` entry
  // (`researchGpu.status`), so the card is bound to exactly that.
  return ref.success
    ? buildResearchInboxItem('held-job', target, {
        ...common,
        ref: ref.data,
        record: heldJobAsListed({ ...ref.data, project: ref.data.project ?? '' })
      })
    : null
}

/** Escalations and held jobs, which have no record of their own. */
export function signalInboxItems(
  signals: readonly ResearchAttentionSignalEntry[],
  target: ResearchInboxTarget
): ResearchInboxItem[] {
  return signals
    .filter((signal) => signal.worktreeId === target.worktreeId)
    .map((signal) => signalItem(signal, target))
    .filter((item): item is ResearchInboxItem => item !== null)
}
