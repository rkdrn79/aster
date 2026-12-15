import { Archive, MoreHorizontal, Plus } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'

type Props = {
  workspaceId: string | null
  actionsHost: HTMLElement | null
  hasArchived: boolean
  showArchived: boolean
  onShowArchivedChange: (value: boolean) => void
  onCreate: () => void
}

export function ResearchExperimentActions({
  workspaceId,
  actionsHost,
  hasArchived,
  showArchived,
  onShowArchivedChange,
  onCreate
}: Props): React.JSX.Element | null {
  if (!actionsHost) {
    return null
  }
  return createPortal(
    <div className="flex items-center gap-1">
      {hasArchived ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={translate('research.tree.experimentOptions', 'Experiment options')}
            >
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onShowArchivedChange(!showArchived)}>
              <Archive aria-hidden />
              {showArchived
                ? translate('research.experimentPage.hideArchived', 'Hide archived')
                : translate('research.tree.showArchived', 'Show archived')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={translate('research.experimentPage.createExperiment', 'Create experiment')}
        title={translate('research.tree.newExperiment', 'New experiment')}
        disabled={!workspaceId}
        onClick={onCreate}
      >
        <Plus aria-hidden />
      </Button>
    </div>,
    actionsHost
  )
}
