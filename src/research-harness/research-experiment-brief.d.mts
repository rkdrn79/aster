// Results are `unknown`: callers validate them with the schemas in shared/research/research-experiment-brief.ts.

/** An Experiment's experiment.json brief. */
export function readExperimentBrief(projectPath: string, experiment: string): Promise<unknown>

/** Patches an Experiment's brief; `by: 'user'` from the person. */
export function updateExperimentBrief(
  projectPath: string,
  experiment: string,
  patch: Record<string, unknown>,
  options?: { by?: 'user' | 'agent' }
): Promise<unknown>
