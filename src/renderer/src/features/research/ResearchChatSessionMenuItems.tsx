import { ClipboardCopy, Download, Link, Link2, Pencil, Trash2 } from 'lucide-react'
import type { Tab } from '../../../../shared/tab-types'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { ResearchChatBranchMenuItem } from './ResearchChatBranchMenuItem'
import { copyResearchChatMarkdown, exportResearchChatMarkdown } from './research-chat-export'
import { copyResearchChatLink } from './research-chat-link'

/**
 * Copy link, Copy as Markdown and Export as Markdown…: the chat's link, or the whole chat, to the
 * clipboard or the Mac.
 */
export function ResearchChatExportMenuItems({ tab }: { tab: Tab }): React.JSX.Element | null {
  if (tab.contentType !== 'agent-session' || !tab.entityId) {
    return null
  }
  return (
    <>
      <DropdownMenuItem onSelect={() => void copyResearchChatLink(tab)}>
        <Link aria-hidden /> {translate('research.chatLink.copyMenu', 'Copy link')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void copyResearchChatMarkdown(tab)}>
        <ClipboardCopy aria-hidden />{' '}
        {translate('research.chatExport.copyMenu', 'Copy as Markdown')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void exportResearchChatMarkdown(tab)}>
        <Download aria-hidden />{' '}
        {translate('research.chatExport.exportMenu', 'Export as Markdown…')}
      </DropdownMenuItem>
    </>
  )
}

/**
 * What a research pane's chat menu offers for the chat it shows: rename (where the title can be
 * edited in place), branch, link to an Experiment, delete.
 */
export function ResearchChatSessionMenuItems({
  tab,
  experiments,
  linkedExperiment,
  openBranch,
  onRename,
  onLink,
  onDelete
}: {
  tab: Tab
  experiments: readonly ExperimentRecord[]
  linkedExperiment: ExperimentRecord | null
  openBranch?: (sessionId: string) => void
  /** Absent where the pane has no title to edit. */
  onRename?: () => void
  onLink: (experimentId: string | null) => void
  onDelete: () => void
}): React.JSX.Element {
  return (
    <>
      <DropdownMenuSeparator />
      {onRename ? (
        <DropdownMenuItem onSelect={onRename}>
          <Pencil aria-hidden /> {translate('research.hub.renameChat', 'Rename chat')}
        </DropdownMenuItem>
      ) : null}
      <ResearchChatBranchMenuItem tab={tab} open={openBranch} />
      <ResearchChatExportMenuItems tab={tab} />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Link2 aria-hidden />{' '}
          {translate('research.chatPane.linkExperiment', 'Link to Experiment')}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuLabel>
            {translate('research.chatPane.experiment', 'Experiment')}
          </DropdownMenuLabel>
          <DropdownMenuCheckboxItem checked={!linkedExperiment} onSelect={() => onLink(null)}>
            {translate('research.chatPane.noExperiment', 'None')}
          </DropdownMenuCheckboxItem>
          {experiments.length > 0 ? <DropdownMenuSeparator /> : null}
          {experiments.map((experiment) => (
            <DropdownMenuCheckboxItem
              key={experiment.id}
              checked={linkedExperiment?.id === experiment.id}
              onSelect={() => onLink(experiment.id)}
            >
              {experiment.name}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem variant="destructive" onSelect={onDelete}>
        <Trash2 aria-hidden />{' '}
        {translate('research.chatPane.deleteConversation', 'Delete conversation…')}
      </DropdownMenuItem>
    </>
  )
}
