import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import type { SubmissionStatus } from '../../../../shared/research/conference-deadlines'
import type { EditionStatus } from './research-deadline-timeline'

function statusLabel(status: SubmissionStatus): string {
  switch (status) {
    case 'submitted':
      return translate('research.deadlinesPage.status.submitted', 'Submitted')
    case 'accepted':
      return translate('research.deadlinesPage.status.accepted', 'Accepted')
    case 'rejected':
      return translate('research.deadlinesPage.status.rejected', 'Rejected')
  }
}

type Props = {
  status: EditionStatus
  title: string
  /** Offer "Mark submitted" on this row; other rows of an unsubmitted paper stay quiet. */
  offerSubmit: boolean
  disabled?: boolean
  onChange: (status: SubmissionStatus | null) => void
}

export function ResearchDeadlineStatusMenu({
  status,
  title,
  offerSubmit,
  disabled,
  onChange
}: Props): React.JSX.Element | null {
  if (status === 'none') {
    return offerSubmit ? (
      <Button
        variant="outline"
        size="xs"
        disabled={disabled}
        aria-label={translate(
          'research.deadlinesPage.status.markAs',
          'Mark {{title}} as submitted',
          { title }
        )}
        onClick={() => onChange('submitted')}
      >
        {translate('research.deadlinesPage.markSubmitted', 'Mark submitted')}
      </Button>
    ) : null
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="secondary"
          size="xs"
          disabled={disabled}
          aria-label={translate(
            'research.deadlinesPage.status.paperStatus',
            '{{title}} paper status: {{status}}',
            { title, status: statusLabel(status) }
          )}
        >
          {statusLabel(status)}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={status}
          onValueChange={(value) => {
            if (value === 'submitted' || value === 'accepted' || value === 'rejected') {
              onChange(value)
            }
          }}
        >
          <DropdownMenuRadioItem value="submitted">
            {statusLabel('submitted')}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="accepted">{statusLabel('accepted')}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="rejected">{statusLabel('rejected')}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onChange(null)}>
          {translate('research.deadlinesPage.status.notSubmitted', 'Not submitted')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
