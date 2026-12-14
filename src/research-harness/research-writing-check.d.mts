// Results are `unknown`: callers validate them with the schemas in shared/research/research-writing-results.ts.

/** `writing check`: the manuscript's section findings and score. */
export function checkWriting(
  projectPath: string,
  options?: { file?: string | null; section?: string | null }
): Promise<unknown>
