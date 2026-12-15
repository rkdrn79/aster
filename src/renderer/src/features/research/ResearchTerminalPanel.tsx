import { Suspense, lazy, useState } from 'react'
import { Plus, SquareTerminal } from 'lucide-react'
import type { TerminalTab } from '../../../../shared/terminal-tab-types'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { useResearchPanelHost, usePublishResearchPanelSubject } from './research-panel-host'
import { ResearchPanelToolbar, ResearchToolbarIconButton } from './ResearchPanelToolbar'
import { openResearchView } from './research-navigation'

const AgentTerminalPreview = lazy(() =>
  import('@/components/dashboard-popout/AgentTerminalPreview').then((module) => ({
    default: module.AgentTerminalPreview
  }))
)

const NO_TERMINALS: readonly TerminalTab[] = []

function terminalLabel(tab: TerminalTab): string {
  return (
    tab.customTitle ??
    tab.aiVaultTitle?.title ??
    tab.quickCommandLabel ??
    tab.generatedTitle ??
    tab.defaultTitle ??
    tab.title
  )
}

/**
 * A terminal of the open workspace, live and typeable beside the chat. It mirrors the same
 * terminal the Workbench shows, so a command typed in either appears in both.
 */
export function ResearchTerminalPanel(): React.JSX.Element {
  const host = useResearchPanelHost()
  const workspaceId = useAppStore((state) => state.activeWorktreeId)
  const terminals = useAppStore((state) =>
    workspaceId ? (state.tabsByWorktree[workspaceId] ?? NO_TERMINALS) : NO_TERMINALS
  )
  const [picked, setPicked] = useState<string | null>(null)
  const wanted = picked ?? host?.target ?? null
  const shown = terminals.find((tab) => tab.id === wanted) ?? terminals[0] ?? null
  usePublishResearchPanelSubject(shown ? `terminal "${terminalLabel(shown)}"` : null)

  function createTerminal(): void {
    if (!workspaceId) {
      return
    }
    const tab = useAppStore.getState().createTab(workspaceId, undefined, undefined, {
      activate: false
    })
    setPicked(tab.id)
  }

  if (!workspaceId) {
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        {translate('research.panels.terminal.noWorkspace', 'Open a project to use its terminals')}
      </p>
    )
  }
  const picker =
    terminals.length > 0 ? (
      <Select value={shown?.id ?? ''} onValueChange={setPicked}>
        <SelectTrigger
          size="sm"
          className="h-7 max-w-48 min-w-0"
          aria-label={translate('research.panels.terminal.pick', 'Terminal')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {terminals.map((tab) => (
            <SelectItem key={tab.id} value={tab.id}>
              {terminalLabel(tab)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : (
      <span className="px-1 text-xs text-muted-foreground">
        {translate('research.panels.terminal.none', 'No terminal yet')}
      </span>
    )
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/* Why in the tab bar: the terminal's first line sits right under the tabs. */}
      <ResearchPanelToolbar order={10}>
        {picker}
        <ResearchToolbarIconButton
          icon={Plus}
          label={translate('research.panels.terminal.new', 'New terminal')}
          onClick={createTerminal}
        />
      </ResearchPanelToolbar>
      {shown?.ptyId ? (
        <Suspense fallback={null}>
          <AgentTerminalPreview key={shown.ptyId} ptyId={shown.ptyId} className="min-h-0 flex-1" />
        </Suspense>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-4 text-center">
          <SquareTerminal aria-hidden className="size-4 text-muted-foreground" />
          <p className="max-w-xs text-sm text-muted-foreground">
            {shown
              ? translate(
                  'research.panels.terminal.starting',
                  'This terminal starts once the Workbench shows it'
                )
              : translate(
                  'research.panels.terminal.empty',
                  'Start a terminal here, or open one in the Workbench'
                )}
          </p>
          <Button size="sm" variant="outline" onClick={() => openResearchView('terminal')}>
            {translate('research.panels.terminal.openWorkbench', 'Open Workbench')}
          </Button>
        </div>
      )}
    </section>
  )
}
