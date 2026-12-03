import { useEffect, useState } from 'react'
import type { ResearchRunWatchSummary } from '../../../../shared/research/research-run-agent-status'
import { researchWatchText } from './research-watch-condition-text'

const REFRESH_MS = 30_000

/** `<targetId>:<jobId>` of a Compute row, as job watches name it. */
export function researchJobWatchKey(targetId: string, jobId: string): string {
  return `${targetId}:${jobId}`
}

export type ResearchJobWatchLabel = { text: string; title: string }

/** Active `research watch --job` labels by job, e.g. `Watched: when it ends`. */
export function researchJobWatchLabels(
  watches: readonly ResearchRunWatchSummary[]
): Map<string, ResearchJobWatchLabel> {
  const grouped = new Map<string, ResearchRunWatchSummary[]>()
  for (const watch of watches) {
    if (watch.kind !== 'job' || !watch.job || watch.state !== 'active') {
      continue
    }
    const key = researchJobWatchKey(watch.targetId ?? 'local', watch.job.jobId)
    grouped.set(key, [...(grouped.get(key) ?? []), watch])
  }
  const labels = new Map<string, ResearchJobWatchLabel>()
  for (const [key, entries] of grouped) {
    const owners = [...new Set(entries.map((entry) => entry.owner ?? 'no agent'))]
    labels.set(key, {
      text: researchWatchText(entries.flatMap((entry) => entry.conditions)),
      title: `Wakes ${owners.join(', ')} · ${entries.map((entry) => entry.id).join(', ')}`
    })
  }
  return labels
}

/** This app's job watches, re-read every 30 s while Compute is open. */
export function useResearchJobWatchLabels(): ReadonlyMap<string, ResearchJobWatchLabel> {
  const [labels, setLabels] = useState<ReadonlyMap<string, ResearchJobWatchLabel>>(new Map())
  useEffect(() => {
    // Why feature-detect: a window whose preload predates watches has no list.
    const list = (window.api.researchWatches ?? {}).list
    if (!list) {
      return
    }
    let active = true
    const read = (): void => {
      void list({})
        .then((watches) => {
          if (active) {
            setLabels(researchJobWatchLabels(watches))
          }
        })
        .catch(() => undefined)
    }
    read()
    const timer = window.setInterval(read, REFRESH_MS)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])
  return labels
}
