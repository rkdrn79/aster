import { Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import type { ResearchMemoryReason } from '../../../../shared/research/research-memory'
import { memoryReasonLabel, RESEARCH_MEMORY_REASONS } from './research-memory-labels'

function ReasonMenu({
  label,
  heading,
  disabled,
  onPick
}: {
  label: string
  heading: string
  disabled: boolean
  onPick: (reason: ResearchMemoryReason) => void
}): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="xs" variant="ghost" disabled={disabled}>
          {label}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>{heading}</DropdownMenuLabel>
        {RESEARCH_MEMORY_REASONS.map((reason) => (
          <DropdownMenuItem key={reason} onSelect={() => onPick(reason)}>
            {memoryReasonLabel(reason)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Approve, or reject or defer with a reason picked from the closed set; the same three on the card and the panel. */
export function ResearchMemoryDecision({
  busy,
  onDecide
}: {
  busy: boolean
  onDecide: (
    decision: 'approved' | 'rejected' | 'deferred',
    reason: ResearchMemoryReason | null
  ) => void
}): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-end gap-1" aria-busy={busy}>
      <ReasonMenu
        label={translate('research.memory.defer', 'Defer')}
        heading={translate('research.memory.deferWhy', 'Why defer?')}
        disabled={busy}
        onPick={(reason) => onDecide('deferred', reason)}
      />
      <ReasonMenu
        label={translate('research.memory.reject', 'Reject')}
        heading={translate('research.memory.rejectWhy', 'Why reject?')}
        disabled={busy}
        onPick={(reason) => onDecide('rejected', reason)}
      />
      <Button size="xs" disabled={busy} onClick={() => onDecide('approved', null)}>
        <Check aria-hidden />
        {translate('research.memory.approve', 'Approve')}
      </Button>
    </div>
  )
}
