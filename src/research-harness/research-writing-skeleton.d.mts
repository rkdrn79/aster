// Results are `unknown`: callers validate them with the schemas in shared/research/research-writing-results.ts.

/** Every section's skeleton draft. */
export function listWritingSkeletons(projectPath: string): Promise<unknown>

/**
 * Writes a section's skeleton lines; `by: 'user'` from the person. `review: true` asks the person
 * to check it before drafting; without it the file keeps what it had (a plan nobody waits on).
 */
export function setWritingSkeleton(
  projectPath: string,
  section: string,
  input: {
    lines?: Record<string, string> | null
    notes?: string | null
    by: 'user' | 'agent'
    review?: boolean
  }
): Promise<unknown>

/**
 * The person's confirmation of a section's skeleton: `by: 'user-in-chat'` is their yes in the
 * chat, passed on with their own words as `quote`.
 */
export function confirmWritingSkeleton(
  projectPath: string,
  section: string,
  input?: { by?: 'user' | 'user-in-chat'; quote?: string | null }
): Promise<unknown>
