import type {
  ExperimentRecord,
  ResearchRunRecord
} from '../../../../shared/research/research-records'
import type { SampleJudgeRun } from './research-sample-judge-prompt'
import { researchRecordsSlug } from './research-host-records'
import { catalogRunReference } from './use-research-harness-experiment'

/** A Run the harness can rate: a catalog Run here or on a server running Aster. */
export type RatableRun = { run: ResearchRunRecord; ref: string; experiment: string }

/** Catalog Runs in one project, the baseline's when it is one, since a ledger is per project. */
export function ratableRuns(
  runs: ResearchRunRecord[],
  experiments: readonly ExperimentRecord[],
  anchorId: string | null
): RatableRun[] {
  const entries = runs.flatMap((run): RatableRun[] => {
    const ref = catalogRunReference(run)
    const slug = researchRecordsSlug(
      experiments.find((experiment) => experiment.id === run.experimentId)
    )
    return ref && slug ? [{ run, ref, experiment: ref.slice(0, ref.indexOf('/')) }] : []
  })
  const anchor = entries.find((entry) => entry.run.id === anchorId) ?? entries[0]
  return anchor
    ? entries.filter(
        (entry) =>
          entry.run.hostId === anchor.run.hostId &&
          entry.run.workspacePath === anchor.run.workspacePath
      )
    : []
}

export function judgeRun({ run, ref, experiment }: RatableRun): SampleJudgeRun {
  return { ref, experiment, name: run.name, outputsPath: run.outputsPath ?? null }
}
