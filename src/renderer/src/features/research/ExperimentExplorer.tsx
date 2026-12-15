import { useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { selectResearchWorkspaceContext } from './research-workspace-context'
import { useResearchRecords } from './research-records-store'
import { createResearchExperiment } from './research-experiment-create'
import { ResearchExperimentList } from './ResearchExperimentList'
import { ResearchExperimentActions } from './ResearchExperimentActions'
import { openResearchView } from './research-navigation'
import { experimentSwitchPage, openResearchExperimentPage } from './research-experiment-page'
import { useExperimentChatPanel } from './research-experiment-agent-chat'
import { researchConversationHome } from './research-conversation-home'
import { openProjectAgentPage } from './research-project-agent-page'
import { useResearchLibrary } from './research-library-store'
import { requestWritingAgentFocus } from './research-writing-agent-focus'
import { projectWritingRecordId } from './research-writing-project'
import { useResearchExperimentSync } from './use-research-experiment-sync'
import { researchErrorText } from './research-error-text'
import { linkResearchConversation } from './research-conversation-link'
import type { ResearchConversationDrag } from './research-conversation-drag'
import type { Tab } from '../../../../shared/tab-types'
import type {
  ExperimentRecord,
  ResearchRunRecord
} from '../../../../shared/research/research-records'
import { selectResearchExperimentRecord } from './research-experiment-select'
import { useResearchExperimentSidebarStatus } from './use-research-experiment-sidebar-status'
import { groupExperimentConversations } from './research-experiment-conversations'
import { useDeleteResearchExperiment } from './research-experiment-delete'
import {
  renameResearchExperiment,
  toggleArchiveResearchExperiment
} from './research-experiment-manage'

const NO_TABS: Tab[] = []
const NO_RUNS: ResearchRunRecord[] = []

export function ExperimentExplorer({
  actionsHost,
  expanded,
  onExpand
}: {
  actionsHost: HTMLElement | null
  expanded: boolean
  onExpand: () => void
}): React.JSX.Element {
  const context = useAppStore(useShallow(selectResearchWorkspaceContext))
  const deleteExperiment = useDeleteResearchExperiment()
  const tabs = useAppStore((state) =>
    context.workspaceId ? (state.unifiedTabsByWorktree[context.workspaceId] ?? NO_TABS) : NO_TABS
  )
  const document = useResearchRecords((state) => state.document)
  const loading = useResearchRecords((state) => state.loading)
  const saving = useResearchRecords((state) => state.saving)
  const error = useResearchRecords((state) => state.error)
  const [name, setName] = useState('')
  const [adding, setAdding] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [query, setQuery] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [actionOwner, setActionOwner] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const renameSettled = useRef(false)
  const activeView = useAppStore((state) => state.activeView)
  const workspaceIdentity = JSON.stringify([
    context.hostId,
    context.workspaceId,
    context.workspacePath
  ])
  const scopedExperiments =
    document?.experiments.filter(
      (experiment) =>
        experiment.hostId === context.hostId && experiment.workspaceId === context.workspaceId
    ) ?? []
  const statuses = useResearchExperimentSidebarStatus(
    scopedExperiments,
    document?.runs ?? NO_RUNS,
    expanded
  )
  const conversationsByExperiment = useMemo(
    () => groupExperimentConversations(document, tabs, context.workspaceId, context.hostId),
    [document, tabs, context.workspaceId, context.hostId]
  )

  useEffect(() => {
    void useResearchRecords.getState().load()
  }, [])
  const catalogSyncIssue = useResearchExperimentSync()

  async function create(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    if (!name.trim()) {
      return
    }
    setCreating(true)
    setActionError(null)
    setActionOwner(workspaceIdentity)
    try {
      if (await createResearchExperiment(context, name)) {
        setName('')
        setAdding(false)
      }
    } catch (cause) {
      setActionError(
        translate('research.tree.createFailed', 'Could not create the experiment. {{reason}}', {
          reason: researchErrorText(cause)
        })
      )
    } finally {
      setCreating(false)
    }
  }

  async function select(id: string): Promise<void> {
    try {
      await selectResearchExperimentRecord(id)
    } catch {
      // The store keeps the save failure visible.
    }
  }

  function startRename(experiment: ExperimentRecord): void {
    renameSettled.current = false
    setRenamingId(experiment.id)
    setRenameValue(experiment.name)
  }

  function cancelRename(): void {
    renameSettled.current = true
    setRenamingId(null)
  }

  /** Enter and blur both land here; the first one wins and an unchanged name saves nothing. */
  async function commitRename(): Promise<void> {
    const id = renamingId
    const name = renameValue.trim()
    if (renameSettled.current || !id) {
      return
    }
    renameSettled.current = true
    setRenamingId(null)
    if (!name || name === scopedExperiments.find((entry) => entry.id === id)?.name) {
      return
    }
    await renameResearchExperiment(id, name)
  }

  /** A docked chat opens beside its notebook, a Writing chat in Writing, others in Workbench. */
  function openConversation(tab: Tab): void {
    const home = researchConversationHome(
      useResearchRecords.getState().document,
      useResearchLibrary.getState().document,
      context.hostId,
      tab.worktreeId,
      tab.entityId
    )
    if (home.kind === 'experiment') {
      useExperimentChatPanel.getState().setOpen(home.experimentId, true)
      openResearchExperimentPage(home.experimentId, 'notebook')
    } else if (home.kind === 'writing') {
      requestWritingAgentFocus(
        projectWritingRecordId({
          hostId: context.hostId ?? 'local',
          workspaceId: tab.worktreeId
        })
      )
      openResearchView('research-writing')
    } else if ((home.kind === 'rebuttal' || home.kind === 'figures') && context.hostId) {
      openProjectAgentPage(
        home.kind,
        { hostId: context.hostId, workspaceId: tab.worktreeId },
        tab.entityId
      )
    } else {
      const state = useAppStore.getState()
      state.setActiveView('terminal')
      state.activateTab(tab.id, { worktreeId: tab.worktreeId })
    }
  }

  async function linkConversation(
    source: ResearchConversationDrag,
    experimentId: string
  ): Promise<void> {
    try {
      await linkResearchConversation(source, experimentId)
      setActionError(null)
    } catch (cause) {
      setActionOwner(workspaceIdentity)
      setActionError(
        translate(
          'research.experimentPage.linkFailed',
          'Could not link the conversation. {{reason}}',
          { reason: researchErrorText(cause) }
        )
      )
    }
  }

  return (
    <section
      className="space-y-2 py-1"
      aria-label={translate('research.experimentPage.listLabel', 'Experiment list')}
    >
      <ResearchExperimentActions
        actionsHost={actionsHost}
        workspaceId={context.workspaceId}
        hasArchived={scopedExperiments.some((experiment) => experiment.archived)}
        showArchived={showArchived}
        onShowArchivedChange={setShowArchived}
        onCreate={() => {
          if (!expanded) {
            onExpand()
            setAdding(true)
          } else {
            setAdding((value) => !value)
          }
        }}
      />
      {(actionOwner === workspaceIdentity && actionError) || catalogSyncIssue ? (
        <p role="alert" className="px-2 text-xs text-destructive">
          {actionOwner === workspaceIdentity && actionError ? actionError : catalogSyncIssue}
        </p>
      ) : null}
      {adding ? (
        <form onSubmit={(event) => void create(event)} className="space-y-2 px-2">
          <Input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={translate('research.tree.experimentName', 'Experiment name')}
            aria-label={translate('research.tree.experimentName', 'Experiment name')}
            maxLength={120}
          />
          <Button
            size="xs"
            type="submit"
            disabled={saving || creating || !name.trim() || !context.workspaceId}
          >
            {translate('research.tree.createExperiment', 'Create')}
          </Button>
        </form>
      ) : null}
      <ResearchExperimentList
        experiments={scopedExperiments}
        selectedExperimentId={document?.selectedExperimentId ?? null}
        experimentOpen={activeView === 'research-runs' || activeView === 'research-compare'}
        statuses={statuses}
        hasDocument={Boolean(document)}
        loading={loading}
        workspaceId={context.workspaceId}
        query={query}
        onQueryChange={setQuery}
        showArchived={showArchived}
        renamingId={renamingId}
        renameValue={renameValue}
        onRenameValueChange={setRenameValue}
        onRenameStart={startRename}
        onRenameCommit={() => void commitRename()}
        onRenameCancel={cancelRename}
        onSelect={(id) => {
          const page = experimentSwitchPage()
          void select(id).then(() => openResearchExperimentPage(id, page))
        }}
        onArchive={(experiment) => void toggleArchiveResearchExperiment(experiment)}
        onDelete={(experiment) => void deleteExperiment(experiment)}
        onLinkConversation={(source, experimentId) => void linkConversation(source, experimentId)}
        conversationsByExperiment={conversationsByExperiment}
        onOpenConversation={openConversation}
      />
      {error ? (
        <p role="alert" className="px-2 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  )
}
