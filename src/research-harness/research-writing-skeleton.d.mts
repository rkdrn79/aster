// Results are `unknown`: callers validate them with the schemas in shared/research/research-writing-results.ts.

/** Every section's skeleton draft. */
export function listWritingSkeletons(projectPath: string): Promise<unknown>

/** Writes a section's skeleton lines; `by: 'user'` from the person. */
export function setWritingSkeleton(
  projectPath: string,
  section: string,
  input: { lines?: Record<string, string> | null; notes?: string | null; by: 'user' | 'agent' }
): Promise<unknown>

/** The person's confirmation of a section's skeleton. */
export function confirmWritingSkeleton(
  projectPath: string,
  section: string,
  input?: { by?: 'user' }
): Promise<unknown>
