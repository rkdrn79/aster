// Results are `unknown`: callers validate them with the schemas in shared/research/research-run-summary.ts.

/** Each Run's stored summary.json of an Experiment, as written. */
export function readRunSummaries(projectPath: string, experiment: string): Promise<unknown>

/** Deterministic summaries for one Run or every Run of an Experiment. */
export function organizeRuns(
  projectPath: string,
  options?: { run?: string | null; experiment?: string | null }
): Promise<unknown>
