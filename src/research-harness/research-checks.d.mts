// Results are `unknown`: callers validate them with the schemas in shared/research/research-quality-findings.ts.

/** `check`: the deterministic rule checks of an Experiment or one of its Runs. */
export function runChecks(
  projectPath: string,
  options?: { experiment?: string | null; run?: string | null }
): Promise<unknown>
