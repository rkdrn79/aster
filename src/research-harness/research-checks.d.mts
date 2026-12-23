// Results are `unknown`: callers validate them with the schemas in shared/research/research-quality-findings.ts.

/** `check`: the deterministic rule checks of an Experiment or one of its Runs. */
export function runChecks(
  projectPath: string,
  options?: {
    experiment?: string | null
    run?: string | null
    /** Skip the stats of finished Runs checked this recently in this process (polls). */
    reuseInputsWithinMs?: number
    /** Hears about a check that recomputes many Runs. */
    onProgress?: ((progress: { experiment: string; done: number; total: number }) => void) | null
  }
): Promise<unknown>
