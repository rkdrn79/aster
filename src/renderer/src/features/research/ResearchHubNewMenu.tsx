import { useImperativeHandle, useState } from 'react'
import { Plus, SquareTerminal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useOptionalShortcutLabel } from '@/hooks/useShortcutLabel'
import { translate } from '@/i18n/i18n'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { defaultResearchChatAgent, useResearchAgentMenuModel } from './ResearchAgentPicker'
import { ResearchAgentMenuRows } from './ResearchAgentMenuRows'
import { researchHostOfflineText } from './research-host-records'
import type { ResearchHubScope } from './research-hub-scope'
import { useFiguresHostOffline } from './use-figures-host-offline'

/** What ⌘T asks of the menu: start the default agent, or open the menu while there is none. */
export type ResearchHubNewMenuHandle = { startDefault: () => void }

/**
 * The hub's "+": a menu of what can open as a tab, as Orca and Paseo have it. The agents first,
 * the person's default marked with ⌘T (which starts it without the menu), then Terminal. On a
 * server that is not connected the menu says so and offers nothing it cannot open.
 */
export function ResearchHubNewMenu({
  scope,
  launching,
  handleRef,
  onLaunch,
  onTerminal
}: {
  scope: ResearchHubScope
  launching: boolean
  /** For ⌘T, which the hub's tab keys own. */
  handleRef?: React.Ref<ResearchHubNewMenuHandle>
  onLaunch: (agent: TuiAgent) => void
  onTerminal: () => void
}): React.JSX.Element {
  const model = useResearchAgentMenuModel(scope.workspaceId)
  const offline = useFiguresHostOffline(scope.hostId)
  const shortcut = useOptionalShortcutLabel('tab.newTerminal')
  const [open, setOpen] = useState(false)
  const defaultAgent = defaultResearchChatAgent(model)
  useImperativeHandle(
    handleRef,
    () => ({
      startDefault: () => {
        if (defaultAgent && !offline && !launching) {
          onLaunch(defaultAgent)
        } else {
          setOpen(true)
        }
      }
    }),
    [defaultAgent, launching, offline, onLaunch]
  )
  const label = translate('research.hub.newTab', 'New tab')
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon-xs"
          variant="quiet"
          aria-label={label}
          title={label}
          data-research-hub-new=""
        >
          <Plus aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-60" data-research-hub-new-menu="">
        {offline ? (
          <DropdownMenuItem disabled data-research-hub-offline="">
            {researchHostOfflineText()}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuLabel>{translate('research.hub.newMenu.chat', 'New chat')}</DropdownMenuLabel>
        <ResearchAgentMenuRows
          model={model}
          disabled={launching || offline}
          shortcut={shortcut}
          onPick={onLaunch}
        />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={offline}
          data-research-hub-new-terminal=""
          onSelect={onTerminal}
        >
          <SquareTerminal aria-hidden />
          {translate('research.hub.newMenu.terminal', 'Terminal')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
