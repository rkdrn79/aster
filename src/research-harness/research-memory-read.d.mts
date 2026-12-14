// Results are `unknown`: callers validate them with the schemas in shared/research/research-memory.ts.

/** `memory list`: the project's memory records in one view, with counts. */
export function listMemory(
  projectPath: string,
  options?: { view?: string; type?: string | null; now?: Date }
): Promise<unknown>
