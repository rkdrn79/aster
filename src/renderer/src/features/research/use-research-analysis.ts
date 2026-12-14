import { useEffect, useMemo, useState } from 'react'
import type { ResearchAnalysisItem } from '../../../../shared/research/research-analysis'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { installWindowVisibilityInterval } from '@/lib/window-visibility-interval'
import { currentAnalyses } from './research-analysis-preview'
import { researchErrorText } from './research-error-text'
import { researchRecords } from './research-host-record-routes'
import { researchRecordsPollMs, researchRecordsSlug } from './research-host-records'

const POLL_MS = 15_000
const NO_ITEMS: ResearchAnalysisItem[] = []

export type ResearchAnalysesState = {
  /** False outside catalog Experiments on this computer or a server running Aster. */
  available: boolean
  /** Not superseded, newest first. */
  items: ResearchAnalysisItem[]
  loading: boolean
  error: string | null
}

type Snapshot = {
  owner: string
  items: ResearchAnalysisItem[]
  error: string | null
  signature: string
}

/**
 * analysis.jsonl of a catalog Experiment, here or on its server, re-read every 15 s (30 s on a
 * server) while the window is visible.
 */
export function useResearchAnalyses(
  experiment: ExperimentRecord | undefined
): ResearchAnalysesState {
  const slug = researchRecordsSlug(experiment)
  const workspacePath = experiment?.workspacePath ?? null
  const hostId = experiment?.hostId ?? null
  const workspaceId = experiment?.workspaceId ?? null
  const available = Boolean(slug && workspacePath)
  const owner = JSON.stringify([hostId, workspaceId, workspacePath, slug])
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)

  useEffect(() => {
    if (!slug || !workspacePath || !hostId || !workspaceId) {
      return
    }
    const host = { hostId, workspaceId }
    let active = true
    let reading = false
    const read = async (): Promise<void> => {
      if (reading) {
        return
      }
      reading = true
      const result = await researchRecords.analysis
        .list(host, { workspacePath, experiment: slug })
        .then(
          (value) => ({ items: currentAnalyses(value.items), error: null }),
          (cause: unknown) => ({ items: null, error: researchErrorText(cause) })
        )
      reading = false
      if (!active) {
        return
      }
      setSnapshot((current) => {
        const previous = current?.owner === owner ? current : null
        const items = result.items ?? previous?.items ?? NO_ITEMS
        const signature = JSON.stringify([items, result.error])
        return previous?.signature === signature
          ? previous
          : { owner, items, error: result.error, signature }
      })
    }
    const stop = installWindowVisibilityInterval({
      run: () => void read(),
      intervalMs: researchRecordsPollMs(hostId, POLL_MS)
    })
    return () => {
      active = false
      stop()
    }
  }, [owner, hostId, slug, workspaceId, workspacePath])

  const current = snapshot?.owner === owner ? snapshot : null
  return useMemo(
    () => ({
      available,
      items: current?.items ?? NO_ITEMS,
      loading: available && !current,
      error: current?.error ?? null
    }),
    [available, current]
  )
}
