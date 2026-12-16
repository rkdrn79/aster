import { PanelRightClose, PanelRightOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatOptionalPrimaryShortcutLabel } from '@/hooks/useShortcutLabel'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import type { ResearchPanelDockLayout } from './research-panel-dock-layout'
import { toggleResearchPanelDock } from './research-panel-dock-collapse'

/**
 * Folds the whole dock away and back, beside "+ Panel" in the hub header so it stays in reach
 * while the dock is folded. Folded, it says how many panels wait behind it. Hidden with no panels.
 */
export function ResearchPanelDockToggle({
  projectKey,
  layout
}: {
  projectKey: string | null
  layout: ResearchPanelDockLayout
}): React.JSX.Element | null {
  const keybindings = useAppStore((state) => state.keybindings)
  const count = Object.keys(layout.panels).length
  if (!projectKey || count === 0) {
    return null
  }
  const shortcut = formatOptionalPrimaryShortcutLabel('research.panels.toggleDock', keybindings)
  const { collapsed } = layout
  const label = collapsed
    ? translate('research.panels.expandHidden', 'Expand panels ({{hidden}} hidden)', {
        hidden: count
      })
    : translate('research.panels.collapse', 'Collapse panels')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size={collapsed ? 'sm' : 'icon-sm'}
          variant="ghost"
          aria-label={label}
          aria-pressed={collapsed}
          aria-keyshortcuts={shortcut ?? undefined}
          data-research-panel-dock-toggle={collapsed ? 'collapsed' : 'expanded'}
          onClick={() => toggleResearchPanelDock(projectKey)}
        >
          {collapsed ? <PanelRightOpen aria-hidden /> : <PanelRightClose aria-hidden />}
          {collapsed ? <span className="tabular-nums">{count}</span> : null}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {label}
        {shortcut ? <span className="ml-2 font-mono text-background/70">{shortcut}</span> : null}
      </TooltipContent>
    </Tooltip>
  )
}
