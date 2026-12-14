import { z } from 'zod'
import { RESEARCH_RECORD_ROOTS } from '../../../shared/research/research-run-reference'
import { createResearchJsonDocumentStore } from '../research-json-document-store'

/**
 * The Runs this runtime is carrying results back for: a desktop for the Runs it carried over SSH,
 * a home orcad for the Runs it sent through a mirror. One that restarts, or wakes from sleep,
 * picks them up again from here; a Run leaves the list when it has ended and its last results
 * are copied.
 */
const text = z.string().min(1).max(4096)

export const researchRemoteActiveRunSchema = z
  .object({
    /** The SSH target the home project lives on; null when it is on this computer. */
    homeTargetId: text.nullable(),
    project: text,
    recordRoot: z.enum(RESEARCH_RECORD_ROOTS),
    experiment: text,
    runId: text,
    server: text,
    targetId: text,
    runDirectory: text,
    projectRoot: text,
    launcher: z.enum(['slurm', 'detached']),
    jobId: text.nullable(),
    pid: z.number().int().nullable(),
    /** How much of the remote metrics.jsonl and train.log is already in the home Run. */
    metricsOffset: z.number().int().nonnegative(),
    logOffset: z.number().int().nonnegative(),
    startedAt: text,
    /** Passes in a row that found the launcher gone while the Run still read as running. */
    goneCount: z.number().int().nonnegative(),
    /** Passes that saw the Run end while its harness was still writing the digest and summary. */
    settleCount: z.number().int().nonnegative().default(0),
    lastError: z.string().max(1000).nullable(),
    /** Set when the Run went through a registered mirror; the home orcad then reads it via the relay. */
    mirrorId: text.optional()
  })
  .strict()
export type ResearchRemoteActiveRun = z.infer<typeof researchRemoteActiveRunSchema>

const documentSchema = z
  .object({
    schemaVersion: z.literal(1),
    revision: z.number().int().nonnegative().optional(),
    runs: z.array(researchRemoteActiveRunSchema).max(500)
  })
  .strict()

const store = createResearchJsonDocumentStore({
  fileName: 'remote-runs.json',
  schema: documentSchema,
  empty: () => ({ schemaVersion: 1 as const, revision: 0, runs: [] }),
  label: 'Remote Runs'
})

export function researchRemoteRunKey(
  run: Pick<ResearchRemoteActiveRun, 'homeTargetId' | 'project' | 'experiment' | 'runId'>
): string {
  return JSON.stringify([run.homeTargetId, run.project, run.experiment, run.runId])
}

export async function readResearchRemoteActiveRuns(): Promise<ResearchRemoteActiveRun[]> {
  return (await store.read()).runs
}

export async function addResearchRemoteActiveRun(run: ResearchRemoteActiveRun): Promise<void> {
  await store.update((current) => ({
    ...current,
    runs: [
      ...current.runs.filter((item) => researchRemoteRunKey(item) !== researchRemoteRunKey(run)),
      run
    ]
  }))
}

export async function updateResearchRemoteActiveRun(
  key: string,
  change: (run: ResearchRemoteActiveRun) => ResearchRemoteActiveRun
): Promise<void> {
  await store.update((current) => ({
    ...current,
    runs: current.runs.map((run) => (researchRemoteRunKey(run) === key ? change(run) : run))
  }))
}

export async function removeResearchRemoteActiveRun(key: string): Promise<void> {
  await store.update((current) => ({
    ...current,
    runs: current.runs.filter((run) => researchRemoteRunKey(run) !== key)
  }))
}
