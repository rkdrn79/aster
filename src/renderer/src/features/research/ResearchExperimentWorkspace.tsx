import { useState } from 'react'
import {
  useResearchPanelHost,
  useResearchPanelMenuItems,
  usePublishResearchPanelSubject
} from './research-panel-host'
import { ResearchPanelExperimentPicker } from './ResearchPanelExperimentPicker'
import { translate } from '@/i18n/i18n'
import { FlaskConical, FolderSync, MessageSquareText, MoreHorizontal, Plus } from 'lucide-react'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { ResearchEmptyState, ResearchPageBody, ResearchPageHeader } from './ResearchPageLayout'
import { briefIsEmpty, briefStatusLabel } from './research-experiment-brief-form'
import {
  useExperimentWorkspace,
  type ExperimentWorkspace
} from './research-experiment-workspace-state'
import { ResearchExperimentAgentPane } from './ResearchExperimentAgentPane'
import { useExperimentChatPanel } from './research-experiment-agent-chat'
import { ResearchExperimentDetails } from './ResearchExperimentDetails'
import { ResearchExperimentNotebook } from './ResearchExperimentNotebook'
import { ResearchExperimentAgentSplit } from './ResearchExperimentAgentSplit'
import {
  ResearchExperimentPageMenu,
  ResearchExperimentPageTabs
} from './ResearchExperimentPageTabs'
import { experimentPage, type ExperimentPage } from './research-experiment-page'
import { useResearchExperimentPageShortcut } from './use-research-experiment-page-shortcut'
import { ResearchWandbExperimentLink } from './ResearchWandbLinks'
import { researchExperimentStatusView } from '../../../../shared/research/research-experiment-status'

function StatusChip({ workspace }: { workspace: ExperimentWorkspace }): React.JSX.Element | null {
  const brief = workspace.brief.brief
  if (!brief || (briefIsEmpty(brief) && !workspace.runs.length)) {
    return null
  }
  const view = researchExperimentStatusView(
    brief,
    workspace.runs.map((run) => workspace.statusOf(run).state)
  )
  return (
    <Badge
      variant="secondary"
      className="align-middle"
      title={
        view.derived
          ? translate(
              'research.experimentWorkspace.statusDerived',
              "Follows this Experiment's Runs and conclusion. Set a status in the brief to override it."
            )
          : undefined
      }
    >
      {view.status === 'running' ? (
        <span aria-hidden className="size-1.5 rounded-full bg-status-success" />
      ) : null}
      {briefStatusLabel(view.status)}
    </Badge>
  )
}

/** Attach run and Organize results now: rarely needed, so behind the header's overflow. */
function useMoreActions(workspace: ExperimentWorkspace): {
  organizing: boolean
  runOrganize: () => Promise<void>
} {
  const [organizing, setOrganizing] = useState(false)
  const { organize } = workspace
  async function runOrganize(): Promise<void> {
    if (!organize || organizing) {
      return
    }
    setOrganizing(true)
    try {
      await organize()
    } finally {
      setOrganizing(false)
    }
  }
  // Why in the tab's menu: inside a panel the dock tab's "⋯" already holds the panel's options.
  useResearchPanelMenuItems(
    workspace.experiment
      ? [
          {
            id: 'attach',
            label: translate('research.experimentWorkspace.attachRun', 'Attach run'),
            icon: Plus,
            onSelect: workspace.openAttach
          },
          {
            id: 'organize',
            label: translate('research.experimentWorkspace.organizeNow', 'Organize results now'),
            icon: FolderSync,
            disabled: !organize || organizing,
            onSelect: () => void runOrganize()
          }
        ]
      : []
  )
  return { organizing, runOrganize }
}

function MoreActions({
  workspace,
  more
}: {
  workspace: ExperimentWorkspace
  more: ReturnType<typeof useMoreActions>
}): React.JSX.Element {
  const { organize } = workspace
  const { organizing, runOrganize } = more
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={translate(
            'research.experimentWorkspace.moreActions',
            'More experiment actions'
          )}
          title={translate('research.experimentWorkspace.moreActions', 'More experiment actions')}
          aria-busy={organizing || undefined}
        >
          {organizing ? <LoadingSpinner className="size-4" /> : <MoreHorizontal aria-hidden />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={workspace.openAttach}>
          <Plus aria-hidden />
          {translate('research.experimentWorkspace.attachRun', 'Attach run')}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!organize || organizing} onSelect={() => void runOrganize()}>
          <FolderSync aria-hidden />
          {translate('research.experimentWorkspace.organizeNow', 'Organize results now')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * One screen per Experiment (ADR-003): its notebook in the middle, its agent docked beside it, and
 * Runs, Compare, and Outputs as Details one tab away. The Runs and Compare views both render it.
 */
export function ResearchExperimentWorkspace({
  pageTab
}: {
  /** The view that opened the screen: Compare starts on Compare, Runs on the notebook. */
  pageTab: 'runs' | 'compare'
}): React.JSX.Element {
  // Why: in a hub panel the hub chat is the agent, and each panel keeps its own page.
  const panel = useResearchPanelHost()
  const [panelPage, setPanelPage] = useState<ExperimentPage>(
    panel?.kind === 'experiment' ? 'notebook' : 'runs'
  )
  const pageWorkspace = useExperimentWorkspace(pageTab, panel ? panelPage : null)
  const { experiment } = pageWorkspace
  const page = panel ? panelPage : pageWorkspace.page
  const setPage = panel ? setPanelPage : pageWorkspace.setPage
  // Why: Details and the notebook switch pages through the workspace; a panel keeps its own.
  const workspace: ExperimentWorkspace = panel
    ? {
        ...pageWorkspace,
        page,
        setPage,
        openRun: (runId: string) => {
          setPanelPage('runs')
          pageWorkspace.openRun(runId)
        },
        openAttach: () => {
          setPanelPage('runs')
          pageWorkspace.openAttach()
        }
      }
    : pageWorkspace
  usePublishResearchPanelSubject(
    experiment
      ? page === 'notebook'
        ? `notebook of experiment "${experiment.name}"`
        : `${page} of experiment "${experiment.name}"`
      : null
  )
  const savedChatOpen = useExperimentChatPanel((state) =>
    experiment ? !state.closedIds[experiment.id] : false
  )
  const chatOpen = !panel && savedChatOpen
  const setChatOpen = useExperimentChatPanel((state) => state.setOpen)
  useResearchExperimentPageShortcut(experiment && !panel ? workspace.togglePage : null)
  const more = useMoreActions(workspace)
  return (
    <section
      className="flex min-h-0 flex-1 flex-col bg-background text-foreground"
      aria-label={translate('research.experimentWorkspace.label', 'Experiment')}
    >
      <Tabs
        value={page}
        onValueChange={(value) => {
          const next = experimentPage(value)
          if (next) {
            setPage(next)
          }
        }}
        className="contents"
      >
        <ResearchPageHeader
          title={experiment?.name ?? translate('research.experimentWorkspace.label', 'Experiment')}
          context={
            experiment ? (
              <span className="inline-flex items-center gap-2">
                <StatusChip workspace={workspace} />
                {workspace.remoteHost}
              </span>
            ) : undefined
          }
          actions={
            experiment ? (
              <>
                {panel ? (
                  <ResearchExperimentPageMenu page={page} onPageChange={setPage} />
                ) : (
                  <ResearchExperimentPageTabs />
                )}
                <ResearchWandbExperimentLink experiment={experiment} />
                {panel ? (
                  <ResearchPanelExperimentPicker selectedId={experiment.id} />
                ) : (
                  <Button
                    variant={chatOpen ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={chatOpen}
                    onClick={() => setChatOpen(experiment.id, !chatOpen)}
                  >
                    <MessageSquareText aria-hidden />
                    {translate('research.experimentWorkspace.chat', 'Chat')}
                  </Button>
                )}
                {panel ? null : <MoreActions workspace={workspace} more={more} />}
              </>
            ) : undefined
          }
        />
        {experiment ? (
          <ResearchExperimentAgentSplit
            chatOpen={chatOpen}
            main={
              <>
                {/* Why: kept mounted so a trip to Details keeps the notebook's scroll and drafts. */}
                <TabsContent
                  value="notebook"
                  forceMount
                  className="flex min-h-0 flex-col data-[state=inactive]:hidden"
                >
                  <ResearchExperimentNotebook workspace={workspace} />
                </TabsContent>
                <ResearchExperimentDetails workspace={workspace} />
              </>
            }
            pane={
              panel ? null : (
                <ResearchExperimentAgentPane
                  key={experiment.id}
                  experiment={experiment}
                  visible={chatOpen}
                  className="flex-1"
                />
              )
            }
          />
        ) : (
          <ResearchPageBody>
            <ResearchEmptyState
              icon={FlaskConical}
              title={translate(
                'research.experimentWorkspace.noneSelected',
                'No experiment selected'
              )}
              action={panel ? <ResearchPanelExperimentPicker selectedId={null} /> : undefined}
            >
              {panel
                ? translate('research.panels.experiment.empty', 'Pick an experiment to show here')
                : translate(
                    'research.experimentWorkspace.chooseInSidebar',
                    'Choose an experiment in the sidebar'
                  )}
            </ResearchEmptyState>
          </ResearchPageBody>
        )}
      </Tabs>
    </section>
  )
}
