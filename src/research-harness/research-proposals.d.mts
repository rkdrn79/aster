// Results are `unknown`: callers validate them with the schemas in shared/research/research-proposals.ts.

/** `proposal list`: one Experiment's proposals with their derived state. */
export function listProposals(
  projectPath: string,
  experiment: string,
  options?: { state?: string }
): Promise<unknown>

/** The user's approval or rejection of a pending proposal; refused unless `by` is `'user'`. */
export function decideProposal(
  projectPath: string,
  input: {
    experiment?: string | null
    id: string
    decision: 'approved' | 'rejected'
    note: string | null
    by: 'user'
  }
): Promise<unknown>

/** The person's handoff of an approved `needsCode` proposal to a Workbench chat. */
export function handoffProposal(
  projectPath: string,
  input: { experiment?: string | null; id: string; sessionId: string | null; by: 'user' }
): Promise<unknown>

/** `proposal add`: an agent's proposal; a mirror card carries an `aster_mirror_request/v1`. */
export function addProposal(
  projectPath: string,
  input: {
    experiment: string
    title: string
    rationale: string
    command: string
    cwd?: string | null
    placement?: unknown
    /** The Run needs code changes, so a Workbench chat implements it after the hand-off. */
    needsCode?: boolean
    mirror?: unknown
  }
): Promise<unknown>
