import { toast } from 'sonner'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { translate } from '@/i18n/i18n'
import { selectResearchExperimentRecord } from './research-experiment-select'
import { canOpenResearchPageWindows } from './research-page-window-open'
import { useResearchRecords } from './research-records-store'

/**
 * Archive or restore one Experiment. Archiving clears it as the selected Experiment, so the page
 * on screen does not keep showing a hidden one, and a toast takes it back in one click.
 * Returns whether the change was saved.
 */
export async function toggleArchiveResearchExperiment(
  target: Pick<ExperimentRecord, 'id' | 'name' | 'archived'>
): Promise<boolean> {
  const { id } = target
  const wasSelected = useResearchRecords.getState().document?.selectedExperimentId === id
  try {
    await useResearchRecords.getState().update((current) => ({
      ...current,
      experiments: current.experiments.map((experiment) =>
        experiment.id === id
          ? { ...experiment, archived: !experiment.archived, updatedAt: new Date().toISOString() }
          : experiment
      ),
      selectedExperimentByWorkspace: Object.fromEntries(
        Object.entries(current.selectedExperimentByWorkspace).filter(
          ([, selectedId]) => selectedId !== id
        )
      ),
      selectedExperimentId:
        current.selectedExperimentId === id ? null : current.selectedExperimentId,
      selectedRunId: current.selectedExperimentId === id ? null : current.selectedRunId
    }))
  } catch {
    // The store keeps the save failure visible.
    return false
  }
  if (!target.archived) {
    // Why: archive sits one click from rename, so it must be one click to take back.
    toast(translate('research.tree.archivedToast', 'Archived {{name}}', { name: target.name }), {
      action: {
        label: translate('research.tree.undo', 'Undo'),
        onClick: () =>
          void toggleArchiveResearchExperiment({ ...target, archived: true }).then(() =>
            wasSelected ? selectResearchExperimentRecord(id).catch(() => undefined) : undefined
          )
      }
    })
  }
  return true
}

/** Saves a new name; an empty or unchanged name saves nothing. Returns whether it saved. */
export async function renameResearchExperiment(id: string, name: string): Promise<boolean> {
  const next = name.trim()
  const current = useResearchRecords
    .getState()
    .document?.experiments.find((entry) => entry.id === id)
  if (!next || !current || current.name === next) {
    return false
  }
  try {
    await useResearchRecords.getState().update((document) => ({
      ...document,
      experiments: document.experiments.map((entry) =>
        entry.id === id ? { ...entry, name: next, updatedAt: new Date().toISOString() } : entry
      )
    }))
    return true
  } catch {
    // The store keeps the save failure visible.
    return false
  }
}

/** The records of one Experiment, for the actions that need the whole record. */
export function findResearchExperimentRecord(id: string): ExperimentRecord | undefined {
  return useResearchRecords.getState().document?.experiments.find((entry) => entry.id === id)
}

/**
 * An Experiment in a window of its own: the Experiments page of its workspace, with this
 * Experiment selected first so the window opens on it.
 */
export async function openResearchExperimentInNewWindow(
  experiment: Pick<ExperimentRecord, 'id' | 'workspaceId' | 'hostId'>
): Promise<void> {
  if (!canOpenResearchPageWindows()) {
    return
  }
  await selectResearchExperimentRecord(experiment.id).catch(() => undefined)
  void window.api.researchWindow.openWindow(
    {
      page: 'research-experiments',
      workspaceId: experiment.workspaceId,
      hostId: experiment.hostId
    },
    {}
  )
}
