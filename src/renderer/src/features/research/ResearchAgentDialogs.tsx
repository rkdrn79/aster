import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store'
import { useResearchRecords } from './research-records-store'
import { selectResearchWorkspaceContext } from './research-workspace-context'
import { ResearchDelegateDialog } from './ResearchDelegateDialog'
import { ResearchLoopStartDialog } from './ResearchLoopStartDialog'
import { ResearchBackgroundTasksDialog } from './ResearchBackgroundTasksDialog'
import { closeResearchAgentDialog, useResearchAgentDialog } from './research-agent-dialogs'

/**
 * Delegate, research loop and background tasks for the open workspace, wherever they were asked
 * for: the Terminal panel, ⌘J or the Code layout's header.
 */
export function ResearchAgentDialogs(): React.JSX.Element | null {
  const open = useResearchAgentDialog((state) => state.open)
  const context = useAppStore(useShallow(selectResearchWorkspaceContext))
  const document = useResearchRecords((state) => state.document)
  if (open === null) {
    return null
  }
  const experiment = document?.experiments.find(
    (entry) => entry.id === document.selectedExperimentId
  )
  const sameWorkspace = Boolean(
    experiment &&
    experiment.workspaceId === context.workspaceId &&
    experiment.hostId === context.hostId
  )
  return (
    <>
      <ResearchLoopStartDialog open={open === 'loop'} onClose={closeResearchAgentDialog} />
      {open === 'background-tasks' ? (
        <ResearchBackgroundTasksDialog open onClose={closeResearchAgentDialog} />
      ) : null}
      <ResearchDelegateDialog
        open={open === 'delegate'}
        onClose={closeResearchAgentDialog}
        sourceWorkspaceId={context.workspaceId}
        sourceHostId={context.hostId}
        sourceExperimentId={sameWorkspace ? (experiment?.id ?? null) : null}
      />
    </>
  )
}
