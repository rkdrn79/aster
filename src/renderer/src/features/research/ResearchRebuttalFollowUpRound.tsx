import { Bot } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getIntlLocale, translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import { INSET_WELL, SECTION_TITLE } from './research-surface-classes'

/** A later round of one reviewer: when it came in, what they wrote, and splitting it into concerns. */
export function ResearchRebuttalFollowUpRound({
  round,
  followUp,
  canSplit,
  onSplit
}: {
  round: number
  /** Missing when the round only exists through its concerns. */
  followUp: RebuttalSnapshot['followUps'][number] | undefined
  canSplit: boolean
  onSplit: () => void
}): React.JSX.Element {
  return (
    <div className="space-y-2">
      <h3 className={SECTION_TITLE}>
        {translate('research.rebuttal.review.round', 'Round {{round}}', { round })}
        {followUp ? (
          <span className="ml-2 font-normal text-muted-foreground">
            {translate('research.rebuttal.reviewer.received', 'Received {{date}}', {
              date: new Date(followUp.receivedAt).toLocaleDateString(getIntlLocale())
            })}
          </span>
        ) : null}
      </h3>
      {followUp ? (
        <p
          className={cn(
            INSET_WELL,
            'scrollbar-sleek max-h-40 overflow-auto px-3 py-3 text-xs leading-5 whitespace-pre-wrap'
          )}
        >
          {followUp.text}
        </p>
      ) : null}
      {canSplit ? (
        <Button size="xs" variant="outline" onClick={onSplit}>
          <Bot aria-hidden />{' '}
          {translate('research.rebuttal.reviewer.splitRound', 'Split this round into concerns')}
        </Button>
      ) : null}
    </div>
  )
}
