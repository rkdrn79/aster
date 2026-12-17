import { Settings } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'
import type { NewTabAgentMenuModel } from '@/components/tab-bar/use-new-tab-agent-menu-rows'
import { chatUnavailableLabel, rowTitle } from '@/components/tab-bar/tab-agent-row-presentation'
import { translate } from '@/i18n/i18n'
import { AgentIcon, getAgentCatalog } from '@/lib/agent-catalog'
import { useAppStore } from '@/store'
import type { TuiAgent } from '../../../../shared/tui-agent'

/** The agent's name as the app's catalog spells it. */
export function researchAgentMenuName(agent: TuiAgent): string {
  return getAgentCatalog().find((entry) => entry.id === agent)?.label ?? agent
}

/**
 * The agents a project can chat with, as rows of a menu: the person's default first and marked,
 * with the chord that starts it, then the others in the Workbench's order, then the ones that
 * cannot chat here with the reason. The hub's "+" menu and every "Start a chat with" list use these
 * rows, so they agree on the order and the marks.
 */
export function ResearchAgentMenuRows({
  model,
  disabled = false,
  shortcut,
  withSettings = false,
  onPick
}: {
  model: NewTabAgentMenuModel
  disabled?: boolean
  /** The chord that starts the default agent here (⌘T in the hub), shown on its row. */
  shortcut?: string | null
  /** Ends with "Agent settings…", where agents are turned on. */
  withSettings?: boolean
  onPick: (agent: TuiAgent) => void
}): React.JSX.Element {
  const openSettingsPage = useAppStore((state) => state.openSettingsPage)
  const openSettingsTarget = useAppStore((state) => state.openSettingsTarget)
  const settings = withSettings ? (
    <DropdownMenuItem
      onSelect={() => {
        openSettingsTarget({ pane: 'agents', repoId: null })
        openSettingsPage()
      }}
    >
      <Settings aria-hidden />
      {translate('auto.components.tab.bar.QuickLaunchButton.348a04c1ad', 'Agent settings…')}
    </DropdownMenuItem>
  ) : null
  if (model.state === 'loading') {
    return (
      <>
        <DropdownMenuItem disabled>
          {translate('research.panels.terminal.agentsLoading', 'Looking for agents…')}
        </DropdownMenuItem>
        {settings}
      </>
    )
  }
  const rows = model.rows.filter((row) => row.kind === 'chat' || row.kind === 'chat-unavailable')
  const defaultAgent = rows.find((row) => row.kind === 'chat')?.agent ?? null
  return (
    <>
      {rows.length === 0 ? (
        <DropdownMenuItem disabled>
          {translate(
            'research.chat.unavailable',
            'Chat is unavailable for this workspace. Check the host connection and agent support.'
          )}
        </DropdownMenuItem>
      ) : null}
      {rows.map((row) => {
        const name = researchAgentMenuName(row.agent)
        if (row.kind === 'chat-unavailable') {
          return (
            <DropdownMenuItem key={`unavailable:${row.agent}`} disabled>
              <AgentIcon agent={row.agent} size={14} />
              <span className="flex-1">{name}</span>
              <span className="text-muted-foreground">{chatUnavailableLabel(row.reason)}</span>
            </DropdownMenuItem>
          )
        }
        const isDefault = row.agent === defaultAgent
        return (
          <DropdownMenuItem
            key={`chat:${row.agent}`}
            disabled={disabled}
            title={rowTitle(row, name)}
            data-research-agent-row={row.agent}
            data-default={isDefault ? 'true' : undefined}
            onSelect={() => onPick(row.agent)}
          >
            <AgentIcon agent={row.agent} size={14} />
            <span className="flex-1">{name}</span>
            {isDefault ? (
              <span className="text-xs text-muted-foreground">
                {translate('research.hub.newMenu.default', 'Default')}
              </span>
            ) : null}
            {isDefault && shortcut ? <DropdownMenuShortcut>{shortcut}</DropdownMenuShortcut> : null}
          </DropdownMenuItem>
        )
      })}
      {settings}
    </>
  )
}
