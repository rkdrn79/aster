import { useEffect, useMemo, useState } from 'react'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { remoteRunServerKey } from './research-compute-servers'
import { useResearchRecords } from './research-records-store'
import { researchRunRemoteWaiting } from './research-run-remote-text'
import type { ResearchRunStatusFacts } from './research-run-status-label'
import { harnessExperimentSlug, researchHarnessBridge } from './use-research-harness-experiment'
import { useResearchExperimentsShown, useWindowVisible } from './research-experiments-in-view'

const NO_COUNTS: ReadonlyMap<string, number> = new Map()

/** Runs that are on their way to a server, queued there or running there; ended ones do not count. */
export function countRemoteRuns(
  statuses: Iterable<Pick<ResearchRunStatusFacts, 'remote'>>
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const { remote } of statuses) {
    if (!remote || (!researchRunRemoteWaiting(remote) && remote.phase !== 'running')) {
      continue
    }
    const key = remoteRunServerKey(remote.server)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

type Candidate = { experiment: ExperimentRecord; slug: string }

/**
 * How many of the person's Runs are on each server, by `remoteRunServerKey`. Read from the same
 * run.json status the Experiment page uses, once per local Experiment that has a Run recorded as
 * running or unsettled, and again whenever `refreshKey` changes (the page's own refresh).
 */
export function useResearchRemoteRunCounts(
  refreshKey: string | undefined
): ReadonlyMap<string, number> {
  const records = useResearchRecords((state) => state.document)
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(NO_COUNTS)

  useEffect(() => {
    void useResearchRecords.getState().load()
  }, [])

  const candidates = useMemo(() => {
    const experiments = new Map(records?.experiments.map((entry) => [entry.id, entry]) ?? [])
    const byExperiment = new Map<string, Candidate>()
    for (const run of records?.runs ?? []) {
      const experiment = experiments.get(run.experimentId)
      const slug = harnessExperimentSlug(experiment)
      if (
        !experiment ||
        experiment.archived ||
        !slug ||
        (run.execution !== 'running' && run.execution !== 'unknown')
      ) {
        continue
      }
      byExperiment.set(experiment.id, { experiment, slug })
    }
    return [...byExperiment.values()]
  }, [records])
  const candidateKey = JSON.stringify(
    candidates.map((entry) => [entry.experiment.workspacePath, entry.slug])
  )
  const shown = useResearchExperimentsShown()
  const windowVisible = useWindowVisible()

  useEffect(() => {
    const { runStatuses } = researchHarnessBridge()
    if (!runStatuses || !candidates.length || !shown) {
      setCounts(NO_COUNTS)
      return
    }
    // Why: each sample would read every listed Experiment's Runs for a window nobody sees.
    if (!windowVisible) {
      return
    }
    let active = true
    void Promise.all(
      candidates.map((entry) =>
        runStatuses({
          workspacePath: entry.experiment.workspacePath,
          experiment: entry.slug
        }).catch(() => [])
      )
    ).then((lists) => {
      if (active) {
        setCounts(countRemoteRuns(lists.flat()))
      }
    })
    return () => {
      active = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- records are rebuilt on every write; only the candidate Experiments and the page's refresh decide a reread.
  }, [candidateKey, refreshKey, shown, windowVisible])

  return counts
}
