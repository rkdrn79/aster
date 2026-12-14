import { Check, ChevronDown } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { useResearchRecords } from './research-records-store'
import { selectResearchExperimentRecord } from './research-experiment-select'
import { selectResearchWorkspaceContext } from './research-workspace-context'

/**
 * Picks the Experiment a hub panel shows without leaving the hub; the sidebar's Experiment rows
 * open the full Experiment page instead.
 */
export function ResearchPanelExperimentPicker({
  selectedId
}: {
  selectedId: string | null
}): React.JSX.Element | null {
  const { hostId, workspaceId } = useAppStore(
    useShallow((state) => {
      const context = selectResearchWorkspaceContext(state)
      return { hostId: context.hostId, workspaceId: context.workspaceId }
    })
  )
  const experiments = useResearchRecords((state) => state.document?.experiments)
  const choices = (experiments ?? [])
    .filter(
      (experiment) =>
        experiment.workspaceId === workspaceId &&
        experiment.hostId === hostId &&
        !experiment.archived
    )
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
  if (choices.length === 0) {
    return null
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="xs" variant="ghost">
          {translate('research.panels.experiment.switch', 'Experiment')}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-72">
        <DropdownMenuLabel>
          {translate('research.panels.experiment.pick', 'Show in this panel')}
        </DropdownMenuLabel>
        {choices.map((experiment) => (
          <DropdownMenuItem
            key={experiment.id}
            onSelect={() =>
              void selectResearchExperimentRecord(experiment.id).catch(() => undefined)
            }
          >
            <span className="min-w-0 flex-1 truncate">{experiment.name}</span>
            {experiment.id === selectedId ? <Check aria-hidden /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
