export function initializeResearchProject(
  projectPath: string,
  /** Project-relative paths to existing files; the catalog points there instead of `paper/`. */
  paths?: { manuscript?: string; pdf?: string; bibliography?: string; papers?: string },
  /** `createPaper: false` registers paths without writing a template manuscript or bibliography. */
  options?: { createPaper?: boolean }
): Promise<{
  project: string
  /** `aster` for `.aster/` (ADR-004); `legacy` for a project that already had `research/`. */
  layout: 'aster' | 'legacy'
  paths: { root: string; experiments: string; manuscript: string; references: string }
  /** Absolute paths of the catalog and of the files the catalog points at. */
  files: { catalog: string; manuscriptSource: string; bibliography: string; papers: string }
  status: Record<string, 'created' | 'existing'>
}>

export function createExperiment(
  projectPath: string,
  name: string,
  options?: { createPaper?: boolean }
): Promise<{
  project: string
  slug: string
  status: 'created' | 'existing'
}>

/** The Run's folder and its run.json as first written. `launch` carries what the harness observed. */
export function createRun(
  projectPath: string,
  options: {
    experiment: string
    name?: string
    id?: string
    command?: string
    config?: string
    metricDefinitions?: string[]
    datasetId?: string
    datasetRevision?: string
    split?: string
    evaluatorRevision?: string
  },
  launch?: {
    execution?: Record<string, unknown>
    code?: Record<string, unknown>
    launch?: Record<string, unknown>
    job?: Record<string, unknown> | null
    agent?: Record<string, unknown> | null
    files?: Record<string, string | Buffer>
  } | null
): Promise<{
  project: string
  experiment: string
  runId: string
  /** `<experiment>/<run-id>`. */
  ref: string
  paths: { run: string; manifest: string; metrics: string; log: string; artifacts: string }
  manifest: Record<string, unknown>
}>
