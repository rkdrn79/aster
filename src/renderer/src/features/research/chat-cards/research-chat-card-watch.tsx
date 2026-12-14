import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { researchWatchConditionText } from '../research-watch-condition-text'
import { NOTICE_CARD } from '../research-surface-classes'
import { ResearchChatCardFrame } from './research-chat-card-frame'
import { sendToThisChat } from './research-chat-card-send'
import type { ResearchChatCardProps } from './research-chat-card-types'

/** What the agent is told when the person asks it to look, since Aster could not wake it. */
export function watchCheckPrompt(
  run: string,
  watchId: string,
  conditions: readonly string[]
): string {
  return [
    `Aster could not wake you for watch ${watchId} on ${run}${
      conditions.length ? ` (${conditions.join('; ')})` : ''
    }.`,
    'Check the Run once now with the harness, and carry on from what it says.'
  ].join(' ')
}

/**
 * A watch fired but Aster gave up waking the agent that set it, so nothing is looking at the
 * Run. The person can ask the agent to check once, or let it go. The watch list is read-only,
 * so a decision here is only remembered in this chat.
 */
export function ResearchChatWatchCard({
  card,
  chat,
  decided
}: ResearchChatCardProps<'watch'>): React.JSX.Element {
  const { watch, condition, reason } = card.data
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const when = researchWatchConditionText(condition)

  async function ask(): Promise<void> {
    setBusy(true)
    setError(null)
    const failure = await sendToThisChat(
      chat,
      watchCheckPrompt(watch.run, watch.id, watch.conditions)
    )
    setBusy(false)
    if (failure) {
      setError(failure)
      return
    }
    decided(
      translate('research.chatCards.watch.asked', 'Asked the agent to check {{run}}', {
        run: watch.run
      })
    )
  }

  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.watch.label', 'Watch could not wake the agent')}
      at={card.at}
    >
      <div className={cn(NOTICE_CARD, 'space-y-2 p-3')}>
        <p className="text-[13px] leading-snug">
          {translate(
            'research.chatCards.watch.summary',
            'The watch on {{run}} fired ({{when}}), but the agent was not woken',
            { run: watch.run, when }
          )}
        </p>
        {reason ? <p className="line-clamp-2 text-xs text-muted-foreground">{reason}</p> : null}
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex items-center justify-end gap-1">
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              decided(
                translate(
                  'research.chatCards.watch.dismissed',
                  'Dismissed the missed wake-up for {{run}}',
                  {
                    run: watch.run
                  }
                )
              )
            }
          >
            {translate('research.chatCards.watch.dismiss', 'Dismiss')}
          </Button>
          <Button size="xs" disabled={busy} onClick={() => void ask()}>
            {busy
              ? translate('research.chatCards.claim.asking', 'Sending…')
              : translate('research.chatCards.watch.ask', 'Ask the agent to check')}
          </Button>
        </div>
      </div>
    </ResearchChatCardFrame>
  )
}
