// Results are `unknown`: callers validate them with the schemas in shared/research/research-quality-findings.ts.

/** `quality list`: an Experiment's findings merged with rule checks. */
export function listFindings(
  projectPath: string,
  options?: { experiment?: string | null; run?: string | null; status?: string }
): Promise<unknown>

/** Records a finding; `createdBy: 'user'` from the person. */
export function addFinding(projectPath: string, input: Record<string, unknown>): Promise<unknown>

/** The person's status change on a finding. */
export function setFindingStatus(
  projectPath: string,
  input: { experiment: string; id: string; status: string; note: string | null; by: 'user' }
): Promise<unknown>
