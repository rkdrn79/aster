import { createPortal } from 'react-dom'
import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useResearchPanelHost, type ResearchPanelMenuItem } from './research-panel-host'

/**
 * Puts a panel's own controls into its dock tab bar while it is the shown tab, so the panel's
 * content starts right under the tabs. Outside a hub panel it renders nothing; pages keep their
 * own header there. `order` places groups left to right (lower first).
 */
export function ResearchPanelToolbar({
  children,
  order = 0,
  className
}: {
  children: React.ReactNode
  order?: number
  className?: string
}): React.JSX.Element | null {
  const toolbar = useResearchPanelHost()?.toolbar ?? null
  if (!toolbar) {
    return null
  }
  return createPortal(
    <div
      data-research-panel-tools=""
      className={cn('flex shrink-0 items-center gap-1', className)}
      style={{ order }}
    >
      {children}
    </div>,
    toolbar
  )
}

/** A small icon button with a tooltip naming it, for a panel's toolbar in the dock tab bar. */
export function ResearchToolbarIconButton({
  icon: Icon,
  label,
  shortcut,
  pressed,
  disabled,
  onClick,
  className,
  ...rest
}: {
  icon: LucideIcon
  label: string
  shortcut?: string
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  className?: string
} & Pick<React.ComponentProps<'button'>, 'aria-keyshortcuts' | 'aria-busy'>): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon-bar"
          variant={pressed ? 'secondary' : 'quiet'}
          aria-label={label}
          aria-pressed={pressed}
          disabled={disabled}
          className={className}
          onClick={onClick}
          {...rest}
        >
          <Icon aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {label}
        {shortcut ? <span className="ml-2 font-mono text-background/70">{shortcut}</span> : null}
      </TooltipContent>
    </Tooltip>
  )
}

/** A page's own "⋯" with the items a hub panel lists in its tab's menu instead. */
export function ResearchMenuItemsDropdown({
  label,
  items
}: {
  label: string
  items: readonly ResearchPanelMenuItem[]
}): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon-xs" variant="ghost" aria-label={label}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item) => {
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
