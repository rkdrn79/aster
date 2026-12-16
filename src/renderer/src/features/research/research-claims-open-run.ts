import { selectResearchRun } from '../../../../shared/research/research-selection'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { openResearchPanelLink } from './research-panel-link-open'
import { selectResearchExperimentRecord } from './research-experiment-select'
import { useResearchRecords } from './research-records-store'
import { catalogRunReference } from './use-research-harness-experiment'

/** The Experiment folder part of a claim's `experiment/run` reference. */
export function claimRunExperiment(runReference: string): string | null {
  const slash = runReference.indexOf('/')
  return slash > 0 ? runReference.slice(0, slash) : null
}

/**
 * Opens the Runs panel on the Experiment a claim's evidence names, with that Run selected when the
 * project's records already list it. Resolves to false when no Experiment here has that folder.
 */
export async function openClaimRun(
  record: Pick<ExperimentRecord, 'hostId' | 'workspaceId'>,
  runReference: string
): Promise<boolean> {
  const slug = claimRunExperiment(runReference)
  const document = useResearchRecords.getState().document
  const experiment = slug
    ? document?.experiments.find(
        (entry) =>
          entry.catalogSlug === slug &&
          entry.workspaceId === record.workspaceId &&
          entry.hostId === record.hostId &&
          !entry.archived
      )
    : undefined
  if (!experiment) {
    return false
  }
  await selectResearchExperimentRecord(experiment.id).catch(() => undefined)
  const run = document?.runs.find((entry) => catalogRunReference(entry) === runReference)
  if (run) {
    await useResearchRecords
      .getState()
      .update((current) => selectResearchRun(current, run.id))
      .catch(() => undefined)
  }
  openResearchPanelLink({ kind: 'runs', target: experiment.id })
  return true
}
