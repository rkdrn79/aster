import { useEffect } from 'react'
import type {
  ExperimentRecord,
  ResearchRunRecord
} from '../../../../shared/research/research-records'
import type { ResearchRunSummary } from '../../../../shared/research/research-run-summary'
import { researchRecords } from './research-host-record-routes'
import { researchRecordsSlug } from './research-host-records'
import { catalogRunReference } from './use-research-harness-experiment'
import type { ResearchRunSummariesState } from './use-research-run-summaries'

const ENDED_STATES = new Set<ResearchRunRecord['execution']>(['succeeded', 'failed', 'cancelled'])
// Why module scope: one attempt per Run per app session, across remounts, so a Run whose
// summary organizing cannot fix never turns into a retry loop.
const attemptedRuns = new Set<string>()

/** A summary written before the Run ended still records the earlier state. */
function summaryIsStale(run: ResearchRunRecord, summary: ResearchRunSummary | null): boolean {
  return !summary || summary.state !== run.execution
}

/** Organizes ended catalog Runs whose summary.json is missing or older than the Run's end. */
export function useResearchAutoOrganize(
  experiment: ExperimentRecord | undefined,
  runs: ResearchRunRecord[],
  summaries: ResearchRunSummariesState
): void {
  const slug = researchRecordsSlug(experiment)
  const workspacePath = experiment?.workspacePath ?? null
  const hostId = experiment?.hostId ?? null
  const workspaceId = experiment?.workspaceId ?? null
  const { byRun, loading, error, refresh } = summaries

  useEffect(() => {
    if (!slug || !workspacePath || !hostId || !workspaceId || loading || error) {
      return
    }
    const stale: string[] = []
    for (const run of runs) {
      const reference = catalogRunReference(run)
      // Why byRun.has: only Runs the last summaries read listed, so an unread one is not "missing".
      if (!reference || !ENDED_STATES.has(run.execution) || !byRun.has(reference)) {
        continue
      }
      const key = JSON.stringify([workspacePath, reference])
      if (!attemptedRuns.has(key) && summaryIsStale(run, byRun.get(reference) ?? null)) {
        attemptedRuns.add(key)
        stale.push(reference)
      }
    }
    if (!stale.length) {
      return
    }
    // Why one call for several: rule checks read the whole Experiment once instead of per Run.
    void researchRecords.organize
      .organize(
        { hostId, workspaceId },
        stale.length === 1 ? { workspacePath, run: stale[0] } : { workspacePath, experiment: slug }
      )
      .then(() => refresh())
      .catch(() => undefined)
  }, [byRun, error, hostId, loading, refresh, runs, slug, workspaceId, workspacePath])
}
