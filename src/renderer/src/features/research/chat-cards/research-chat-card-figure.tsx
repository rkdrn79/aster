import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { undoFigureTurn } from '../research-figure-agent-actions'
import { dismissFigureTurnBar, figureTurnEntry } from '../research-figure-turn'
import { NOTICE_CARD } from '../research-surface-classes'
import { ResearchChatCardFrame } from './research-chat-card-frame'
import type { ResearchChatCardProps } from './research-chat-card-types'

/**
 * What the Figure agent just changed in a figure: keep it, or put the figure back to how it was
 * before the request. The same Keep and Undo the canvas offers, which the canvas shows too.
 */
export function ResearchChatFigureCard({
  card,
  decided
}: ResearchChatCardProps<'figure'>): React.JSX.Element {
  const { target, request, changes } = card.data
  const [busy, setBusy] = useState(false)

  async function undo(): Promise<void> {
    setBusy(true)
    await undoFigureTurn(target)
    setBusy(false)
    // Why look: a failed undo says so in a notice and leaves the turn open, so the card stays.
    if (figureTurnEntry(target)?.barDismissed) {
      decided(
        translate('research.chatCards.figure.undone', 'Undid the agent’s changes to {{figure}}', {
          figure: target.slug
        })
      )
    }
  }

  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.figure.label', 'Figure change')}
      at={card.at}
    >
      <div className={cn(NOTICE_CARD, 'space-y-2 p-3')}>
        <p className="text-[13px] leading-snug tabular-nums">
          {translate(
            'research.chatCards.figure.summary',
            'The agent changed {{count}} elements of {{figure}}',
            {
              count: changes,
              figure: target.slug,
              defaultValue_one: 'The agent changed {{count}} element of {{figure}}'
            }
          )}
        </p>
        {request ? <p className="line-clamp-2 text-xs text-muted-foreground">“{request}”</p> : null}
        <div className="flex items-center justify-end gap-1">
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => void undo()}>
            {translate('research.chatCards.figure.undo', 'Undo')}
          </Button>
          <Button
            size="xs"
            disabled={busy}
            onClick={() => {
              dismissFigureTurnBar(target)
              decided(
                translate(
                  'research.chatCards.figure.kept',
                  'Kept the agent’s changes to {{figure}}',
                  { figure: target.slug }
                )
              )
            }}
          >
            {translate('research.chatCards.figure.keep', 'Keep')}
          </Button>
        </div>
      </div>
    </ResearchChatCardFrame>
  )
}
