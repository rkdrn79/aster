import {
  RESEARCH_RUN_EXECUTION_STATES,
  type ResearchRunExecutionState
} from '../../shared/research/research-run-manifest'
import {
  RESEARCH_PROJECT_JSON_MAX_BYTES,
  indexedRunManifest,
  readResearchProjectCatalog,
  readResearchProjectRunManifest,
  researchProjectRunFiles
} from './research-project-catalog-read'
import type { ResearchProjectRoot } from './research-project-files'

// Why: the Run-end observers (desktop main and orcad) only need each Run's state. The overview
// they used read every shown Run's run.json and metrics once a minute; the Run index keeps the
// states, so a pass looks at the disk only for Runs that have not finished.

/** Runs without an indexed run.json (a pre-ADR-004 project) read from disk, newest first. */
const UNINDEXED_RUNS_PER_EXPERIMENT = 20

export type ResearchRunStateRow = {
  experiment: string
  experimentName: string
  run: string
  runName: string
  state: ResearchRunExecutionState
  finishedAt: string | null
}

function field(value: unknown, key: string): unknown {
  return value && typeof value === 'object' ? Reflect.get(value, key) : undefined
}

// Why not the manifest schema: checking every field of thousands of run.json files each pass
// costs more than the pass; only the state and the end time are read here.
function stateOf(manifest: unknown): Pick<ResearchRunStateRow, 'state' | 'finishedAt'> {
  const state = field(field(manifest, 'execution'), 'state')
  const finishedAt = field(field(manifest, 'launch'), 'finishedAt')
  return {
    state: RESEARCH_RUN_EXECUTION_STATES.find((known) => known === state) ?? 'unknown',
    finishedAt: typeof finishedAt === 'string' ? finishedAt : null
  }
}

/** Every Run's state for the Run-end observers; finished Runs come from the index unread. */
export async function readResearchRunStates(
  root: ResearchProjectRoot
): Promise<ResearchRunStateRow[]> {
  const catalog = await readResearchProjectCatalog(root)
  if (catalog.file.status !== 'present') {
    return []
  }
  const rows: ResearchRunStateRow[] = []
  for (const experiment of catalog.file.value.experiments) {
    let unindexed = 0
    for (const entry of experiment.runs.toReversed()) {
      const files = researchProjectRunFiles(root, experiment.slug, entry.id, entry)
      const indexed = indexedRunManifest(root, files.manifest, RESEARCH_PROJECT_JSON_MAX_BYTES)
      if (!indexed && ++unindexed > UNINDEXED_RUNS_PER_EXPERIMENT) {
        continue
      }
      const manifest = indexed
        ? { status: 'present' as const, value: indexed.value }
        : await readResearchProjectRunManifest(
            root,
            files.manifest,
            RESEARCH_PROJECT_JSON_MAX_BYTES
          )
      rows.push({
        experiment: experiment.slug,
        experimentName: experiment.name || experiment.slug,
        run: entry.id,
        runName: entry.name || entry.id,
        ...stateOf(manifest.status === 'present' ? manifest.value : null)
      })
    }
  }
  return rows
}
