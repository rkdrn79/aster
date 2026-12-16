import { useState } from 'react'
import {
  useResearchPanelHost,
  useResearchPanelMenuItems,
  usePublishResearchPanelSubject,
  type ResearchPanelMenuItem
} from './research-panel-host'
import { ResearchPanelExperimentPicker } from './ResearchPanelExperimentPicker'
import { translate } from '@/i18n/i18n'
import {
  ExternalLink,
  FlaskConical,
  FolderSync,
  MessageSquareText,
  MoreHorizontal,
  Plus,
  WifiOff
} from 'lucide-react'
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
import {
  openWandb,
  ResearchWandbExperimentLink,
  useResearchWandbExperimentUrl
} from './ResearchWandbLinks'
import { useResearchPanelToolbarFolded } from './use-research-panel-toolbar-folded'
import { researchExperimentStatusView } from '../../../../shared/research/research-experiment-status'
import { useResearchHostOutage } from './use-research-host-outage'
import { compareExportMenuItems, useCompareSummaryMode } from './research-compare-export'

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

/** Says once, quietly, that this Experiment's server is out of reach and the page shows its cache. */
function HostOutageNote({ hostId }: { hostId: string }): React.JSX.Element | null {
  const outage = useResearchHostOutage(hostId)
  if (!outage) {
    return null
  }
  return (
    <p
      role="status"
      className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-1.5 text-xs text-muted-foreground"
    >
      <WifiOff aria-hidden className="size-3.5 shrink-0" />
      <span className="min-w-0 truncate">
        {outage.kind === 'offline'
          ? translate(
              'research.runs.serverNotConnectedPage',
              '{{server}} is not connected. Runs and results show what was last recorded.',
              { server: outage.label }
            )
          : translate('research.runs.serverReconnecting', 'Reconnecting to {{server}}…', {
              server: outage.label
            })}
      </span>
    </p>
  )
}

/** Attach run and Organize results now: rarely needed, so behind the header's overflow. */
function useMoreActions(
  workspace: ExperimentWorkspace,
  /** The W&B group link, when the bar has no room for its own button for it. */
  foldedWandbUrl: string | null
): {
  organizing: boolean
  runOrganize: () => Promise<void>
  items: readonly ResearchPanelMenuItem[]
} {
  const summaryMode = useCompareSummaryMode((state) => state.summaryMode)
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
  const items: ResearchPanelMenuItem[] = workspace.experiment
    ? [
        ...(foldedWandbUrl
          ? [
              {
                id: 'wandb',
                label: translate('research.experimentWorkspace.openWandb', 'Open in W&B'),
                icon: ExternalLink,
                onSelect: () => openWandb(foldedWandbUrl)
              }
            ]
          : []),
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
        },
        ...(workspace.page === 'compare'
          ? compareExportMenuItems({
              entries: workspace.compare.entries,
              baselineId: workspace.baseline?.run?.id ?? null,
              summaryMode,
              experimentName: workspace.experiment.name
            })
          : [])
      ]
    : []
  // Why in the tab's menu: inside a panel the dock tab's "⋯" already holds the panel's options.
  useResearchPanelMenuItems(items)
  return { organizing, runOrganize, items }
}

function MoreActions({ more }: { more: ReturnType<typeof useMoreActions> }): React.JSX.Element {
  const { organizing } = more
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
      <DropdownMenuContent align="end" className="w-60">
        {more.items.map((item) => {
          const Icon = item.icon
          return (
            <DropdownMenuItem key={item.id} disabled={item.disabled} onSelect={item.onSelect}>
              {Icon ? <Icon aria-hidden /> : null}
              {item.label}
            </DropdownMenuItem>
          )
        })}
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
  // Why: a narrow dock column has no room for the page menu, the Experiment picker and the W&B
  // link beside its tabs, so the page menu takes the picker's rows and the "⋯" menu the link.
  const folded = useResearchPanelToolbarFolded()
  const wandbUrl = useResearchWandbExperimentUrl(experiment)
  const more = useMoreActions(workspace, folded ? wandbUrl : null)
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
            experiment && !folded ? (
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
                  <ResearchExperimentPageMenu
                    page={page}
                    onPageChange={setPage}
                    switchExperiment={folded ? { selectedId: experiment.id } : undefined}
                  />
                ) : (
                  <ResearchExperimentPageTabs />
                )}
                {folded ? null : <ResearchWandbExperimentLink experiment={experiment} />}
                {panel ? (
                  folded ? null : (
                    <ResearchPanelExperimentPicker selectedId={experiment.id} />
                  )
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
                {panel ? null : <MoreActions more={more} />}
              </>
            ) : undefined
          }
        />
        {experiment ? <HostOutageNote hostId={experiment.hostId} /> : null}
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
