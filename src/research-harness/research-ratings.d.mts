// Results are `unknown`: callers validate them with the schemas in shared/research/research-sample-ratings.ts.

/** `rate list`: sample judgments of an Experiment. */
export function listRatings(
  projectPath: string,
  options: { experiment: string; run?: string | null; against?: string | null; by?: string | null }
): Promise<unknown>

/** Records a sample judgment; `by: 'user'` with an empty `env` from the person. */
export function addRating(
  projectPath: string,
  input: Record<string, unknown>,
  options?: { env?: Record<string, string | undefined> }
): Promise<unknown>

/** `rate summary`: verdict counts of one Run, or of a pair. */
export function summarizeRatings(
  projectPath: string,
  options: { experiment: string; run: string; against?: string | null }
): Promise<unknown>
