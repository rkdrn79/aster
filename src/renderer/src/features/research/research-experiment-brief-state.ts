import { useCallback, useEffect, useMemo, useState } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-visibility-interval'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import type {
  ResearchExperimentBrief,
  ResearchExperimentBriefPatch
} from '../../../../shared/research/research-experiment-brief'
import { researchErrorText } from './research-error-text'
import { researchRecords } from './research-host-record-routes'
import { researchRecordsSlug } from './research-host-records'

// Why poll: agents edit the brief with `brief set` while the Experiment is open.
const REFRESH_MS = 60_000

export type ExperimentBriefState = {
  /** A catalog Experiment on this computer or on a server running Aster. */
  available: boolean
  loaded: boolean
  brief: ResearchExperimentBrief | null
  error: string | null
  read: () => Promise<void>
  /** Writes only the given fields, then re-reads; throws what the harness refused. */
  update: (patch: ResearchExperimentBriefPatch) => Promise<void>
}

type BriefSnapshot = { owner: string; brief: ResearchExperimentBrief | null; error: string | null }

/** The Experiment's brief from experiment.json, re-read every minute while the window is visible. */
export function useExperimentBrief(experiment: ExperimentRecord | undefined): ExperimentBriefState {
  const slug = researchRecordsSlug(experiment)
  const workspacePath = experiment?.workspacePath ?? null
  const hostId = experiment?.hostId ?? null
  const workspaceId = experiment?.workspaceId ?? null
  const owner = JSON.stringify([hostId, workspaceId, workspacePath, slug])
  const [snapshot, setSnapshot] = useState<BriefSnapshot | null>(null)
  const available = Boolean(slug && workspacePath)

  const read = useCallback(async (): Promise<void> => {
    if (!slug || !workspacePath || !hostId || !workspaceId) {
      return
    }
    try {
      const result = await researchRecords.brief.show(
        { hostId, workspaceId },
        { workspacePath, experiment: slug }
      )
      setSnapshot({ owner, brief: result.brief, error: null })
    } catch (cause) {
      setSnapshot((current) => ({
        owner,
        brief: current?.owner === owner ? current.brief : null,
        error: researchErrorText(cause)
      }))
    }
  }, [hostId, owner, slug, workspaceId, workspacePath])

  useEffect(
    () => installWindowVisibilityInterval({ run: () => void read(), intervalMs: REFRESH_MS }),
    [read]
  )

  const update = useCallback(
    async (patch: ResearchExperimentBriefPatch): Promise<void> => {
      if (!slug || !workspacePath || !hostId || !workspaceId) {
        throw new Error('Briefs are available for research catalog projects.')
      }
      await researchRecords.brief.update(
        { hostId, workspaceId },
        { workspacePath, experiment: slug, patch }
      )
      await read()
    },
    [hostId, read, slug, workspaceId, workspacePath]
  )

  const current = snapshot?.owner === owner ? snapshot : null
  return useMemo(
    () => ({
      available,
      loaded: current !== null,
      brief: current?.brief ?? null,
      error: current?.error ?? null,
      read,
      update
    }),
    [available, current, read, update]
  )
}
