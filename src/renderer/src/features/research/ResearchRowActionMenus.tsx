import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'

/** One thing a row can do, listed the same in its "⋯" menu and on right-click. */
export type RowAction = {
  id: string
  label: string
  icon?: LucideIcon
  disabled?: boolean
  separatorBefore?: boolean
  run?: () => void
  /** Picks that open from this action (for example the reasons for deferring or rejecting). */
  choices?: readonly { id: string; label: string; run: () => void }[]
}

/** Right-click on a row opens its actions. */
export function RowContextMenu({
  actions,
  children
}: {
  actions: readonly RowAction[]
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        {actions.map((action, index) => (
          <div key={action.id} className="contents">
            {action.separatorBefore && index > 0 ? <ContextMenuSeparator /> : null}
            {action.choices ? (
              <ContextMenuSub>
                <ContextMenuSubTrigger disabled={action.disabled}>
                  {action.icon ? <action.icon aria-hidden /> : null}
                  {action.label}
                </ContextMenuSubTrigger>
                <ContextMenuSubContent className="w-56">
                  {action.choices.map((choice) => (
                    <ContextMenuItem key={choice.id} onSelect={choice.run}>
                      {choice.label}
                    </ContextMenuItem>
                  ))}
                </ContextMenuSubContent>
              </ContextMenuSub>
            ) : (
              <ContextMenuItem disabled={action.disabled} onSelect={action.run}>
                {action.icon ? <action.icon aria-hidden /> : null}
                {action.label}
              </ContextMenuItem>
            )}
          </div>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** The row's "⋯" button: the same actions as right-click. */
export function RowMoreMenu({
  actions,
  disabled
}: {
  actions: readonly RowAction[]
  disabled?: boolean
}): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon-xs"
          variant="ghost"
          disabled={disabled}
          aria-label={translate('research.rowActions.more', 'More actions')}
          title={translate('research.rowActions.more', 'More actions')}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {actions.map((action, index) => (
          <div key={action.id} className="contents">
            {action.separatorBefore && index > 0 ? <DropdownMenuSeparator /> : null}
            {action.choices ? (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger disabled={action.disabled}>
                  {action.icon ? <action.icon aria-hidden /> : null}
                  {action.label}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-56">
                  {action.choices.map((choice) => (
                    <DropdownMenuItem key={choice.id} onSelect={choice.run}>
                      {choice.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : (
              <DropdownMenuItem disabled={action.disabled} onSelect={action.run}>
                {action.icon ? <action.icon aria-hidden /> : null}
                {action.label}
              </DropdownMenuItem>
            )}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
