import { useEffect } from 'react'
import { useAppStore } from '@/store'
import { selectLibraryScopeKeyParts } from '@/features/research/research-workspace-context'
import { useResearchRecords } from '@/features/research/research-records-store'
import { setWebResearchDocument } from '@/web/preload-api/web-research-records-api'
import {
  buildPhoneResearchDocument,
  catalogExperimentsOf,
  type PhoneRecordsWorkspace
} from './phone-research-records-document'
import {
  usePhoneResearchOverviewRefresh,
  usePhoneResearchOverviews
} from './phone-research-overviews'
import { usePhoneProjects } from './use-phone-projects'

let revision = 0
let published = ''

/**
 * Keeps the phone's read-only research document in step with the catalogs the phone has read, so
 * proposal, placement and Mirror cards appear in a chat as they do on the desktop. The open
 * chat's own workspace is read too, since Home only reads each project's first.
 */
export function usePhoneResearchRecordsBridge(chatWorktreeId: string | null): void {
  const { byWorkspaceId } = usePhoneProjects()
  usePhoneResearchOverviewRefresh(chatWorktreeId ? [chatWorktreeId] : [])
  const overviews = usePhoneResearchOverviews((state) => state.byWorktreeId)
  useEffect(() => {
    const state = useAppStore.getState()
    const workspaces: PhoneRecordsWorkspace[] = []
    for (const [workspaceId, entry] of byWorkspaceId) {
      const parts = selectLibraryScopeKeyParts(state, workspaceId)
      const experiments = catalogExperimentsOf(overviews[workspaceId])
      if (parts && experiments.length > 0) {
        workspaces.push({
          workspaceId,
          workspacePath: parts.workspacePath,
          hostId: parts.hostId,
          projectId: entry.project.projectGroupId,
          experiments
        })
      }
    }
    const signature = JSON.stringify(workspaces)
    if (signature === published) {
      return
    }
    published = signature
    revision += 1
    const document = buildPhoneResearchDocument(workspaces, revision, new Date().toISOString())
    setWebResearchDocument(document)
    useResearchRecords.setState({ document, error: null })
  }, [byWorkspaceId, overviews])
}
