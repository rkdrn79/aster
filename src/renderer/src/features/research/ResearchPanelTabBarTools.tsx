import { Maximize2, Minimize2, MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { translate } from '@/i18n/i18n'
import type { ResearchPanel } from './research-panel-dock-layout'
import { researchPanelActions, type ResearchPanelPlace } from './research-panel-actions'
import { exitResearchPanelFocus, toggleResearchPanelFocus } from './research-panel-focus'
import { useResearchPanelChrome } from './research-panel-host'

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform)
export const PANEL_FOCUS_SHORTCUT = IS_MAC ? '⌘.' : 'Ctrl+.'

/**
 * What the "⋯" menu lists: the file path, the page's own actions, then the dock's. It mounts when
 * the menu opens, so a page's items (they change with its state) are read fresh each time.
 */
function ResearchPanelOptionsItems({
  panel,
  projectKey,
  place,
  context
}: {
  panel: ResearchPanel
  projectKey: string
  place: ResearchPanelPlace
  context: string | undefined
}): React.JSX.Element {
  const own = useResearchPanelChrome.getState().menus[panel.id]?.() ?? []
  const actions = researchPanelActions(panel, projectKey, place)
  return (
    <>
      {context ? (
        // Why not a menu label: the path is quiet mono text, not a group heading.
        <p
          className="truncate px-2 py-1.5 font-mono text-2xs text-muted-foreground"
          title={context}
        >
          {context}
        </p>
      ) : null}
      {own.map((item, index) => {
        const Icon = item.icon
        return (
          <div key={item.id} className="contents">
            {item.separatorBefore && (index > 0 || context) ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem disabled={item.disabled} onSelect={item.onSelect}>
              {Icon ? <Icon aria-hidden /> : null}
              {item.label}
              {item.shortcut ? <DropdownMenuShortcut>{item.shortcut}</DropdownMenuShortcut> : null}
            </DropdownMenuItem>
          </div>
        )
      })}
      {actions.map((action, index) => (
        <div key={action.id} className="contents">
          {(action.separatorBefore && index > 0) || (index === 0 && (context || own.length > 0)) ? (
            <DropdownMenuSeparator />
          ) : null}
          <DropdownMenuItem disabled={action.disabled} onSelect={action.run}>
            <action.icon aria-hidden />
            {action.label}
            {action.shortcut ? (
              <DropdownMenuShortcut>{action.shortcut}</DropdownMenuShortcut>
            ) : null}
          </DropdownMenuItem>
        </div>
      ))}
    </>
  )
}

/**
 * The right end of a dock column's tab bar: Focus for the shown panel, and its "⋯" menu with the
 * file path its header used to show, its own secondary actions, then the dock's.
 */
export function ResearchPanelTabBarTools({
  panel,
  projectKey,
  place
}: {
  panel: ResearchPanel
  projectKey: string
  place: ResearchPanelPlace
}): React.JSX.Element {
  const { focused } = place
  const context = useResearchPanelChrome((state) => state.contexts[panel.id])
  const focusLabel = focused
    ? translate('research.panels.exitFocus', 'Back to the chat')
    : translate('research.panels.focus', 'Focus this panel')
  const toggleFocus = (): void =>
    focused ? exitResearchPanelFocus() : toggleResearchPanelFocus(projectKey, panel.id)
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="icon-bar"
            variant={focused ? 'secondary' : 'quiet'}
            aria-label={focusLabel}
            aria-pressed={focused}
            aria-keyshortcuts={IS_MAC ? 'Meta+Period' : 'Control+Period'}
            onClick={toggleFocus}
          >
            {focused ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          {focusLabel}
          <span className="ml-2 font-mono text-background/70">
            {focused ? `Esc · ${PANEL_FOCUS_SHORTCUT}` : PANEL_FOCUS_SHORTCUT}
          </span>
        </TooltipContent>
      </Tooltip>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon-bar"
            variant="quiet"
            aria-label={translate('research.panels.options', 'Panel options')}
          >
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <ResearchPanelOptionsItems
            panel={panel}
            projectKey={projectKey}
            place={place}
            context={context}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
