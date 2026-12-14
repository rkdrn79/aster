import { useCallback, useEffect, useState } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-visibility-interval'
import type {
  ResearchSampleRating,
  ResearchSampleRatingSummary
} from '../../../../shared/research/research-sample-ratings'
import { researchErrorText } from './research-error-text'
import { researchRecords } from './research-host-record-routes'
import { researchRecordsPollMs, type ResearchRecordsOwner } from './research-host-records'

// Why: agent judges write through the CLI, so their ratings must appear without a manual refresh.
const POLL_MS = 10_000

export type SampleRatingSummaryRequest = {
  key: string
  experiment: string
  run: string
  against: string | null
}

type RatingsSnapshot = {
  owner: string
  ratings: ResearchSampleRating[]
  summaries: Record<string, ResearchSampleRatingSummary>
  error: string | null
}

export type SampleRatingsState = {
  ratings: ResearchSampleRating[]
  summaries: Record<string, ResearchSampleRatingSummary>
  loaded: boolean
  error: string | null
  refresh: () => void
}

/**
 * Ratings of the given Experiments' ledgers and the requested summaries, on the project's host,
 * re-read every 10 s (30 s on a server). Pass memoized arrays; a new array identity restarts the
 * polling.
 */
export function useSampleRatings(
  project: ResearchRecordsOwner | null,
  experiments: readonly string[],
  summaryRequests: readonly SampleRatingSummaryRequest[]
): SampleRatingsState {
  const hostId = project?.hostId ?? null
  const workspaceId = project?.workspaceId ?? null
  const workspacePath = project?.workspacePath ?? null
  const owner = JSON.stringify([hostId, workspaceId, workspacePath, experiments, summaryRequests])
  const [snapshot, setSnapshot] = useState<RatingsSnapshot | null>(null)
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((value) => value + 1), [])

  useEffect(() => {
    const path = workspacePath
    if (!hostId || !workspaceId || !path || !experiments.length) {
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
      try {
        const [lists, summaries] = await Promise.all([
          Promise.all(
            experiments.map((experiment) =>
              researchRecords.ratings.list(host, { workspacePath: path, experiment })
            )
          ),
          Promise.all(
            summaryRequests.map(async (request) => {
              const summary = await researchRecords.ratings.summary(host, {
                workspacePath: path,
                experiment: request.experiment,
                run: request.run,
                against: request.against
              })
              return [request.key, summary] as const
            })
          )
        ])
        if (active) {
          setSnapshot({
            owner,
            ratings: lists.flatMap((list) => list.ratings),
            summaries: Object.fromEntries(summaries),
            error: null
          })
        }
      } catch (cause) {
        if (active) {
          setSnapshot((current) => ({
            owner,
            ratings: current?.owner === owner ? current.ratings : [],
            summaries: current?.owner === owner ? current.summaries : {},
            error: researchErrorText(cause)
          }))
        }
      } finally {
        reading = false
      }
    }
    const stop = installWindowVisibilityInterval({
      run: () => void read(),
      intervalMs: researchRecordsPollMs(hostId, POLL_MS)
    })
    return () => {
      active = false
      stop()
    }
  }, [experiments, hostId, owner, revision, summaryRequests, workspaceId, workspacePath])

  const current = snapshot?.owner === owner ? snapshot : null
  return {
    ratings: current?.ratings ?? [],
    summaries: current?.summaries ?? {},
    loaded: current !== null,
    error: current?.error ?? null,
    refresh
  }
}
