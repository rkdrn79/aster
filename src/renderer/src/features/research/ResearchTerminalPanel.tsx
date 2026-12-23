import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Columns2,
  Eraser,
  FileDown,
  PenLine,
  Repeat,
  Search,
  Send,
  SquareTerminal,
  X
} from 'lucide-react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import type { TerminalTab } from '../../../../shared/terminal-tab-types'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { AgentIcon } from '@/lib/agent-catalog'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import {
  useResearchPanelHost,
  usePublishResearchPanelSubject,
  useResearchPanelMenuItems,
  type ResearchPanelMenuItem
} from './research-panel-host'
import { ResearchPanelToolbar } from './ResearchPanelToolbar'
import { openResearchPanel, retargetResearchPanel } from './research-panel-dock-store'
import { useResearchActiveProject } from './research-home-projects'
import { openResearchAgentDialog } from './research-agent-dialogs'
import {
  closeResearchTerminal,
  createResearchShellTerminal,
  findResearchTerminal,
  launchResearchTerminalAgent,
  renameResearchTerminal,
  researchTerminalLabel,
  startResearchTerminalInBackground
} from './research-terminal-launch'
import { isResearchWindowSurface } from './research-window-surface'
import { launchTerminalAgentThroughMainWindow } from './research-window-terminals'
import {
  ResearchTerminalNewButton,
  researchAgentName,
  useResearchTerminalAgents
} from './ResearchTerminalNewButton'
import { useResearchTerminalTools } from './use-research-terminal-tools'
import { formatShortcutLabel } from '@/hooks/useShortcutLabel'

// Why lazy: the live xterm loads with the first terminal, not with the hub.
const ResearchTerminalView = lazy(() =>
  import('./ResearchTerminalView').then((module) => ({ default: module.ResearchTerminalView }))
)

type ListedTerminal = { tab: TerminalTab; workspaceId: string; label: string }
type ListedWorkspace = { id: string; name: string }

/** The terminals of every workspace in the open project, named by workspace when there are several. */
function useProjectTerminals(): ListedTerminal[] {
  const { project } = useResearchActiveProject()
  const activeWorkspaceId = useAppStore((state) => state.activeWorktreeId)
  const workspaces = useMemo<ListedWorkspace[]>(
    () => project?.workspaces ?? (activeWorkspaceId ? [{ id: activeWorkspaceId, name: '' }] : []),
    [activeWorkspaceId, project]
  )
  const tabsByWorkspace = useAppStore(
    useShallow((state) => workspaces.map((workspace) => state.tabsByWorktree[workspace.id]))
  )
  return useMemo(() => {
    const withTerminals = workspaces.filter((_, index) => (tabsByWorkspace[index]?.length ?? 0) > 0)
    return workspaces.flatMap((workspace, index) =>
      (tabsByWorkspace[index] ?? []).map((tab) => ({
        tab,
        workspaceId: workspace.id,
        label:
          withTerminals.length > 1 && workspace.name
            ? `${researchTerminalLabel(tab)} · ${workspace.name}`
            : researchTerminalLabel(tab)
      }))
    )
  }, [tabsByWorkspace, workspaces])
}

/**
 * A terminal of the open project, live and typeable beside the chat. It starts its own processes,
 * so nothing here waits for the Code layout; a terminal there is the same terminal.
 */
export function ResearchTerminalPanel(): React.JSX.Element {
  const host = useResearchPanelHost()
  const workspaceId = useAppStore((state) => state.activeWorktreeId)
  const terminals = useProjectTerminals()
  const agents = useResearchTerminalAgents(workspaceId)
  const [renaming, setRenaming] = useState<string | null>(null)
  const targetId = host?.target ?? null
  const targeted = useAppStore(
    useShallow((state) => {
      const found = findResearchTerminal(state, targetId)
      return found ? { tab: found.tab, workspaceId: found.workspaceId } : null
    })
  )
  const shown =
    targeted ?? terminals.find((entry) => entry.workspaceId === workspaceId) ?? terminals[0] ?? null
  const shownTab = shown?.tab ?? null
  usePublishResearchPanelSubject(shownTab ? `terminal "${researchTerminalLabel(shownTab)}"` : null)

  const tools = useResearchTerminalTools({
    ptyId: shownTab?.ptyId ?? null,
    label: shownTab ? researchTerminalLabel(shownTab) : ''
  })
  const keybindings = useAppStore((state) => state.keybindings)

  const shownId = shownTab?.id ?? null
  const shownWorkspace = shown?.workspaceId ?? null
  const waiting = Boolean(shownTab && !shownTab.ptyId)
  useEffect(() => {
    // Why: a terminal of a parked workspace (or one an agent made) has no process until mounted.
    if (shownId && shownWorkspace && waiting) {
      startResearchTerminalInBackground(shownWorkspace, shownId)
    }
  }, [shownId, shownWorkspace, waiting])

  const show = (tabId: string | null): void => {
    if (host) {
      retargetResearchPanel(host.panelId, tabId)
    }
  }
  const newShell = (): void => {
    const tabId = workspaceId ? createResearchShellTerminal(workspaceId) : null
    if (tabId) {
      show(tabId)
    }
  }
  const newAgent = (agent: TuiAgent): void => {
    if (!workspaceId) {
      return
    }
    if (isResearchWindowSurface()) {
      // Why: the main window starts the agent; its tab shows here once that window answers.
      void launchTerminalAgentThroughMainWindow(workspaceId, agent).then((tabId) => {
        if (tabId) {
          show(tabId)
        }
      })
      return
    }
    const started = launchResearchTerminalAgent(workspaceId, agent)
    if (started === null) {
      toast.error(
        translate('research.panels.terminal.agentFailed', '{{agent}} could not start here', {
          agent: researchAgentName(agent)
        })
      )
    } else if ('tabId' in started) {
      show(started.tabId)
    }
  }
  const closeShown = (): void => {
    if (!shownTab) {
      return
    }
    const next = terminals.find((entry) => entry.tab.id !== shownTab.id)?.tab.id ?? null
    closeResearchTerminal(shownTab.id, { onClosed: () => show(next) })
  }

  const menu: ResearchPanelMenuItem[] = [
    {
      id: 'rename',
      label: translate('research.panels.terminal.rename', 'Rename terminal'),
      icon: PenLine,
      disabled: !shownTab,
      onSelect: () => setRenaming(shownTab ? researchTerminalLabel(shownTab) : null)
    },
    {
      id: 'split',
      label: translate('research.panels.terminal.split', 'New terminal beside'),
      icon: Columns2,
      disabled: !workspaceId,
      onSelect: () => {
        if (workspaceId) {
          const tabId = createResearchShellTerminal(workspaceId)
          openResearchPanel({ kind: 'terminal', target: tabId }, { placement: 'side' })
        }
      }
    },
    {
      id: 'close',
      label: translate('research.panels.terminal.close', 'Close terminal'),
      icon: X,
      disabled: !shownTab,
      onSelect: closeShown
    },
    {
      id: 'find',
      label: translate('research.panels.terminal.find', 'Find in terminal'),
      icon: Search,
      shortcut: formatShortcutLabel('terminal.search', keybindings),
      separatorBefore: true,
      disabled: tools.terminal === null,
      onSelect: tools.openFind
    },
    {
      id: 'clear',
      label: translate('research.panels.terminal.clear', 'Clear terminal'),
      icon: Eraser,
      shortcut: formatShortcutLabel('terminal.clear', keybindings),
      disabled: tools.terminal === null,
      onSelect: tools.clear
    },
    {
      id: 'save-output',
      label: translate('research.panels.terminal.saveOutput', 'Save output…'),
      icon: FileDown,
      disabled: tools.terminal === null,
      onSelect: tools.saveOutput
    },
    {
      id: 'delegate',
      label: translate('research.panels.terminal.delegate', 'Delegate a task'),
      icon: Send,
      separatorBefore: true,
      onSelect: () => openResearchAgentDialog('delegate')
    },
    {
      id: 'loop',
      label: translate('research.workbench.startLoop', 'Start research loop'),
      icon: Repeat,
      onSelect: () => openResearchAgentDialog('loop')
    },
    {
      id: 'tasks',
      label: translate('research.workbench.backgroundTasks', 'Background tasks'),
      icon: Activity,
      onSelect: () => openResearchAgentDialog('background-tasks')
    }
  ]
  useResearchPanelMenuItems(menu)

  if (!workspaceId) {
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        {translate('research.panels.terminal.noWorkspace', 'Open a project to use its terminals')}
      </p>
    )
  }
  const commitRename = (value: string): void => {
    if (shownTab) {
      renameResearchTerminal(shownTab.id, value.trim() || null)
    }
    setRenaming(null)
  }
  const picker =
    renaming !== null ? (
      <Input
        autoFocus
        aria-label={translate('research.panels.terminal.renameField', 'Terminal name')}
        density="compact"
        className="w-44"
        value={renaming}
        onChange={(event) => setRenaming(event.target.value)}
        onBlur={() => commitRename(renaming)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            commitRename(renaming)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            setRenaming(null)
          }
        }}
      />
    ) : terminals.length > 0 ? (
      <Select value={shownTab?.id ?? ''} onValueChange={show}>
        <SelectTrigger
          size="sm"
          className="h-7 max-w-48 min-w-0"
          aria-label={translate('research.panels.terminal.pick', 'Terminal')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {terminals.map((entry) => (
            <SelectItem key={entry.tab.id} value={entry.tab.id}>
              {entry.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : null
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/* Why in the tab bar: the terminal's first line sits right under the tabs. */}
      <ResearchPanelToolbar order={10}>
        {picker}
        <ResearchTerminalNewButton
          workspaceId={workspaceId}
          onShell={newShell}
          onAgent={newAgent}
        />
      </ResearchPanelToolbar>
      {shownTab?.ptyId ? (
        <Suspense fallback={null}>
          <ResearchTerminalView ptyId={shownTab.ptyId} tools={tools} />
        </Suspense>
      ) : shownTab ? (
        <p role="status" className="p-4 text-sm text-muted-foreground">
          {translate('research.panels.terminal.starting', 'Starting the terminal…')}
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-4 text-center">
          <SquareTerminal aria-hidden className="size-4 text-muted-foreground" />
          <p className="max-w-xs text-sm text-muted-foreground">
            {translate('research.panels.terminal.empty', 'No terminal yet in this project')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button size="sm" variant="outline" onClick={newShell}>
              <SquareTerminal aria-hidden />
              {translate('research.panels.terminal.new', 'New terminal')}
            </Button>
            {(agents ?? []).slice(0, 3).map((agent) => (
              <Button key={agent} size="sm" variant="ghost" onClick={() => newAgent(agent)}>
                <AgentIcon agent={agent} size={14} />
                {researchAgentName(agent)}
              </Button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
