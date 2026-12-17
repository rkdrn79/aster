import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  useNewTabAgentMenuRows,
  type NewTabAgentMenuModel
} from '@/components/tab-bar/use-new-tab-agent-menu-rows'
import { useAgentDetectionTargetForWorktree } from '@/hooks/useAgentDetectionTarget'
import { translate } from '@/i18n/i18n'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { ResearchAgentMenuRows, researchAgentMenuName } from './ResearchAgentMenuRows'

type PickerItemsProps = {
  workspaceId: string
  disabled?: boolean
  /** The pane's own launcher, so each pane keeps binding the chat it starts. */
  onPick: (agent: TuiAgent) => void
}

/** The agents this workspace can run, in the Workbench's order with the person's default first. */
export function useResearchAgentMenuModel(workspaceId: string): NewTabAgentMenuModel {
  const detectionTarget = useAgentDetectionTargetForWorktree(workspaceId)
  return useNewTabAgentMenuRows(workspaceId, true, detectionTarget)
}

/**
 * The agent a plain click starts: the first chat this workspace can run, which is the person's
 * default whenever it can. Null while the agents load or when none can chat.
 */
export function defaultResearchChatAgent(model: NewTabAgentMenuModel): TuiAgent | null {
  if (model.state !== 'settled') {
    return null
  }
  return model.rows.find((row) => row.kind === 'chat')?.agent ?? null
}

/**
 * The chat agents this workspace offers, with the same order, marks and "not available as chat"
 * reasons as the hub's "+" menu; picking one calls the pane's launcher.
 */
export function ResearchAgentPickerMenuItems({
  workspaceId,
  disabled,
  onPick
}: PickerItemsProps): React.JSX.Element {
  const model = useResearchAgentMenuModel(workspaceId)
  return <ResearchAgentMenuRows model={model} disabled={disabled} withSettings onPick={onPick} />
}

/**
 * A split button: the face starts a chat with the default agent in one click, and the ▾ beside it
 * lists the others, each with its brand mark. Until an agent can chat, the face opens that list.
 */
export function ResearchAgentPicker({
  workspaceId,
  disabled,
  onPick,
  label,
  children,
  size = 'sm',
  variant = 'outline',
  align = 'center',
  className,
  faceRef,
  shortcut
}: PickerItemsProps & {
  /** The list's heading, e.g. "Start a chat with". */
  label: string
  children: React.ReactNode
  size?: 'xs' | 'sm'
  variant?: 'default' | 'outline' | 'ghost' | 'quiet'
  align?: 'start' | 'center' | 'end'
  className?: string
  /** The face, so a shortcut can press it (⌘T in the hub) and get the same fallback. */
  faceRef?: React.Ref<HTMLButtonElement>
  /** The face's shortcut as the tooltip shows it, e.g. ⌘T in the hub. */
  shortcut?: string | null
}): React.JSX.Element {
  const model = useResearchAgentMenuModel(workspaceId)
  const [open, setOpen] = useState(false)
  const agent = defaultResearchChatAgent(model)
  const agentName = agent ? researchAgentMenuName(agent) : null
  const chooseLabel = translate('research.hub.chooseAgent', 'Choose another agent')
  return (
    // Why the wrapper owns the join: the two halves are plain buttons that meet in a shared edge.
    <div className="inline-flex items-center [&>button]:relative [&>button:first-child]:rounded-r-none [&>button:last-child]:-ml-px [&>button:last-child]:rounded-l-none [&>button:hover]:z-10 [&>button:focus-visible]:z-10">
      <Button
        ref={faceRef}
        size={size}
        variant={variant}
        disabled={disabled}
        className={className}
        title={
          agentName
            ? [
                translate('research.hub.startWithAgent', 'Start a chat with {{agent}}', {
                  agent: agentName
                }),
                shortcut
              ]
                .filter(Boolean)
                .join(' · ')
            : (shortcut ?? undefined)
        }
        onClick={() => (agent ? onPick(agent) : setOpen(true))}
      >
        {children}
      </Button>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            size={size === 'xs' ? 'icon-xs' : 'icon-sm'}
            variant={variant}
            disabled={disabled}
            aria-label={chooseLabel}
            title={chooseLabel}
          >
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align={align} className="min-w-56">
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          <ResearchAgentMenuRows
            model={model}
            disabled={disabled}
            shortcut={shortcut}
            withSettings
            onPick={onPick}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
