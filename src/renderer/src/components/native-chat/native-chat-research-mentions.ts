import type { ResearchDocument } from '../../../../shared/research/research-records'

/** A research record @ can name: the folder the agent reads, shown by its own name. */
export type NativeChatResearchMention = {
  /** Workspace-relative folder with a trailing slash, as an @ file mention inserts it. */
  path: string
  label: string
  kind: 'experiment' | 'run'
  /** The Experiment a Run belongs to. */
  parent?: string
}

const MAX_EXPERIMENTS = 4
const MAX_RUNS = 6
const RESEARCH_RECORDS_DIR = '.aster/'

function relativeFolder(workspacePath: string, filePath: string): string | null {
  const root = workspacePath.replace(/[\\/]+$/, '')
  const normalized = filePath.replace(/\\/g, '/')
  const relative = normalized.startsWith(`${root.replace(/\\/g, '/')}/`)
    ? normalized.slice(root.length + 1)
    : normalized.startsWith('/')
      ? null
      : normalized
  if (!relative) {
    return null
  }
  const slash = relative.lastIndexOf('/')
  return slash > 0 ? `${relative.slice(0, slash)}/` : null
}

function matches(query: string, ...texts: (string | undefined)[]): boolean {
  const needle = query.trim().toLowerCase()
  return needle === '' || texts.some((text) => text?.toLowerCase().includes(needle))
}

/**
 * The project's Experiments and Runs that match an @ query: an Experiment as its records folder,
 * a Run as its own Run folder, so the agent reads the same files the person means. Newest Runs
 * first; archived Experiments are left out.
 */
export function nativeChatResearchMentions(
  document: ResearchDocument | null,
  workspaceId: string | null,
  query: string
): NativeChatResearchMention[] {
  if (!document || !workspaceId) {
    return []
  }
  const experiments = document.experiments.filter(
    (experiment) => experiment.workspaceId === workspaceId && !experiment.archived
  )
  const names = new Map(experiments.map((experiment) => [experiment.id, experiment.name]))
  const experimentRows = experiments
    .filter(
      (experiment) =>
        experiment.catalogSlug && matches(query, experiment.name, experiment.catalogSlug)
    )
    .slice(0, MAX_EXPERIMENTS)
    .map((experiment): NativeChatResearchMention => ({
      path: `${RESEARCH_RECORDS_DIR}experiments/${experiment.catalogSlug}/`,
      label: experiment.name,
      kind: 'experiment'
    }))
  const runRows = document.runs
    .filter((run) => run.workspaceId === workspaceId && names.has(run.experimentId))
    .flatMap((run): NativeChatResearchMention[] => {
      const folder = relativeFolder(run.workspacePath, run.sourcePath)
      const parent = names.get(run.experimentId)
      return folder && matches(query, run.name, parent, folder)
        ? [{ path: folder, label: run.name, kind: 'run', parent }]
        : []
    })
    .toReversed()
    .slice(0, MAX_RUNS)
  return [...experimentRows, ...runRows]
}

/**
 * Files under `.aster/` are the project's own records and caches: they sink below the person's
 * files unless the query asks for them, so `@` leads with the paper and code, not `.gitignore`.
 */
export function demoteResearchRecordFiles(paths: readonly string[], query: string): string[] {
  if (query.trim().startsWith('.')) {
    return [...paths]
  }
  const own = paths.filter((path) => !path.startsWith(RESEARCH_RECORDS_DIR))
  const records = paths.filter((path) => path.startsWith(RESEARCH_RECORDS_DIR))
  return [...own, ...records]
}
