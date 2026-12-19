import { useEffect, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { selectResearchExperiment } from '../../../../shared/research/research-selection'
import { isWebClientLocation } from '@/lib/web-client-location'
import { useAppStore } from '@/store'
import { useResearchRecords } from './research-records-store'
import { selectResearchWorkspaceContext } from './research-workspace-context'
import { useCatalogExperimentSync } from './use-catalog-experiment-sync'

/**
 * What the sidebar's Experiments do: bring the open workspace's harness Experiments and Runs into
 * the records while the person looks at Experiments, and restore the Experiment it last showed.
 * Returns the sync's notice, if any Run could not be added.
 */
export function useResearchExperimentSync(): string | null {
  const context = useAppStore(useShallow(selectResearchWorkspaceContext))
  const document = useResearchRecords((state) => state.document)
  const lastWorkspaceScope = useRef<string | null>(null)
  // Why not in a browser: it has no copy of the desktop's records; its host reads the catalog.
  const desktop = !isWebClientLocation()
  const scopeKey =
    desktop && context.hostId && context.workspaceId
      ? JSON.stringify([context.hostId, context.workspaceId])
      : null

  useEffect(() => {
    if (desktop) {
      void useResearchRecords.getState().load()
    }
  }, [desktop])
  const catalogSyncIssue = useCatalogExperimentSync(context, desktop && Boolean(document))

  useEffect(() => {
    if (!document || !scopeKey || lastWorkspaceScope.current === scopeKey) {
      return
    }
    lastWorkspaceScope.current = scopeKey
    void useResearchRecords
      .getState()
      .update((current) => {
        const active = selectResearchWorkspaceContext(useAppStore.getState())
        if (JSON.stringify([active.hostId, active.workspaceId]) !== scopeKey) {
          return current
        }
        const previous = current.experiments.find(
          (experiment) => experiment.id === current.selectedExperimentId
        )
        const saved = { ...current.selectedExperimentByWorkspace }
        if (previous) {
          saved[JSON.stringify([previous.hostId, previous.workspaceId])] = previous.id
        }
        const selected =
          current.experiments.find(
            (experiment) =>
              experiment.id === saved[scopeKey] &&
              experiment.hostId === active.hostId &&
              experiment.workspaceId === active.workspaceId
          ) ??
          current.experiments.find(
            (experiment) =>
              experiment.hostId === active.hostId &&
              experiment.workspaceId === active.workspaceId &&
              !experiment.archived
          )
        if (selected) {
          saved[scopeKey] = selected.id
          return selectResearchExperiment(
            { ...current, selectedExperimentByWorkspace: saved },
            selected.id
          )
        }
        delete saved[scopeKey]
        return {
          ...current,
          selectedExperimentByWorkspace: saved,
          selectedExperimentId: null,
          selectedRunId: null
        }
      })
      .catch(() => {
        // The store keeps the save failure visible.
      })
  }, [document, scopeKey])
  return catalogSyncIssue
}
