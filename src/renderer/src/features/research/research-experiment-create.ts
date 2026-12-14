import { createBrowserUuid } from '@/lib/browser-uuid'
import { createCatalogExperiment } from './research-experiment-catalog-import'
import { useResearchRecords } from './research-records-store'
import type { selectResearchWorkspaceContext } from './research-workspace-context'

type WorkspaceContext = ReturnType<typeof selectResearchWorkspaceContext>

/**
 * Starts an Experiment in the open workspace. A local one goes through the harness catalog and
 * throws when that fails; a remote one is a record, whose save failure the records store shows.
 * Returns whether the Experiment was made.
 */
export async function createResearchExperiment(
  context: WorkspaceContext,
  name: string
): Promise<boolean> {
  const { workspaceId, workspacePath, hostId } = context
  const trimmed = name.trim()
  if (!trimmed || !workspaceId || !workspacePath || !hostId) {
    return false
  }
  if (hostId === 'local') {
    await createCatalogExperiment(context, trimmed)
    return true
  }
  const now = new Date().toISOString()
  const experiment = {
    id: createBrowserUuid(),
    name: trimmed,
    projectId: context.projectId,
    workspaceId,
    workspacePath,
    hostId,
    archived: false,
    createdAt: now,
    updatedAt: now
  }
  try {
    await useResearchRecords.getState().update((current) => ({
      ...current,
      experiments: [...current.experiments, experiment],
      selectedExperimentByWorkspace: {
        ...current.selectedExperimentByWorkspace,
        [JSON.stringify([experiment.hostId, experiment.workspaceId])]: experiment.id
      },
      selectedExperimentId: experiment.id,
      selectedRunId: null
    }))
    return true
  } catch {
    // The store keeps the save failure visible.
    return false
  }
}
