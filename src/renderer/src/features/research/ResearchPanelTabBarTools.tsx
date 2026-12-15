import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Columns2,
  ExternalLink,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { translate } from '@/i18n/i18n'
import type { ResearchPanel } from './research-panel-dock-layout'
import {
  closeResearchPanel,
  moveResearchPanelToNeighbour,
  moveResearchPanelToNewColumn
} from './research-panel-dock-store'
import { toggleResearchPanelFocus } from './research-panel-focus'
import { researchPanelFullPage } from './research-panel-full-page'
import { useResearchPanelChrome } from './research-panel-host'
import { openResearchView } from './research-navigation'

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform)
export const PANEL_FOCUS_SHORTCUT = IS_MAC ? '⌘.' : 'Ctrl+.'

/**
 * The right end of a dock column's tab bar: Focus for the shown panel, and its "⋯" menu with the
 * file path its header used to show, its own secondary actions, then the dock's.
 */
export function ResearchPanelTabBarTools({
  panel,
  projectKey,
  focused,
  canSplit,
  canMoveLeft,
  canMoveRight
}: {
  panel: ResearchPanel
  projectKey: string
  /** This column holds the panel that fills the hub. */
  focused: boolean
  canSplit: boolean
  canMoveLeft: boolean
  canMoveRight: boolean
}): React.JSX.Element {
  const options = { projectKey }
  const context = useResearchPanelChrome((state) => state.contexts[panel.id])
  const menu = useResearchPanelChrome((state) => state.menus[panel.id])
  const focusLabel = focused
    ? translate('research.panels.exitFocus', 'Back to the chat')
    : translate('research.panels.focus', 'Focus this panel')
  const toggleFocus = (): void => toggleResearchPanelFocus(projectKey, panel.id)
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
          {context ? (
            // Why not a menu label: the path is quiet mono text, not a group heading.
            <p
              className="truncate px-2 py-1.5 font-mono text-2xs text-muted-foreground"
              title={context}
            >
              {context}
            </p>
          ) : null}
          {(menu?.() ?? []).map((item) => {
            const Icon = item.icon
            return (
              <DropdownMenuItem key={item.id} disabled={item.disabled} onSelect={item.onSelect}>
                {Icon ? <Icon aria-hidden /> : null}
                {item.label}
              </DropdownMenuItem>
            )
          })}
          {context || menu ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem onSelect={() => openResearchView(researchPanelFullPage(panel.kind))}>
            <ExternalLink aria-hidden />
            {translate('research.panels.openFullPage', 'Open full page')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={toggleFocus}>
            {focused ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
            {focusLabel}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!canSplit}
            onSelect={() => moveResearchPanelToNewColumn(panel.id, options)}
          >
            <Columns2 aria-hidden />
            {translate('research.panels.openBeside', 'Open beside')}
          </DropdownMenuItem>
          {canMoveLeft ? (
            <DropdownMenuItem onSelect={() => moveResearchPanelToNeighbour(panel.id, -1, options)}>
              <ArrowLeftToLine aria-hidden />
              {translate('research.panels.moveLeft', 'Move to the left column')}
            </DropdownMenuItem>
          ) : null}
          {canMoveRight ? (
            <DropdownMenuItem onSelect={() => moveResearchPanelToNeighbour(panel.id, 1, options)}>
              <ArrowRightToLine aria-hidden />
              {translate('research.panels.moveRight', 'Move to the right column')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => closeResearchPanel(panel.id, options)}>
            <X aria-hidden />
            {translate('research.panels.closePanel', 'Close panel')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
