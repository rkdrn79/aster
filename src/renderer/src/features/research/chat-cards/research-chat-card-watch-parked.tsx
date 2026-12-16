import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { restoreResearchChatName } from '../research-chat-label'
import { useResearchChatPersonName } from '../research-chat-person-name'
import { openResearchHubChatTab } from '../research-hub-chat-tabs'
import { isHostUnreachableCause, researchHostOfflineText } from '../research-host-records'
import { NOTICE_CARD } from '../research-surface-classes'
import {
  researchWatchParkedRefusalText,
  researchWatchParkedSummary
} from '../research-watch-parked-copy'
import { decideResearchWatchParked } from '../research-watch-owner-client'
import { ResearchChatCardFrame } from './research-chat-card-frame'
import type { ResearchChatCardProps } from './research-chat-card-types'

type Action = 'reopen' | 'takeover'

function receiptText(action: Action, here: boolean): string {
  if (action === 'takeover') {
    return translate(
      'research.chatCards.watchParked.tookOver',
      'This chat took over the closed chat’s watches'
    )
  }
  return here
    ? translate('research.chatCards.watchParked.sentHere', 'Sent the kept results to this chat')
    : translate(
        'research.chatCards.watchParked.reopened',
        'Reopened the closed chat and sent its results there'
      )
}

/**
 * Results a chat waited on arrived after its tab was closed, so Aster kept them instead of waking
 * a chat nobody sees. The person reopens that chat and sends them there, or lets the chat this card
 * sits in take over (its watches move here, and its agent hears what the closed one promised).
 * One card per closed chat, however many jobs it waited on.
 */
export function ResearchChatWatchParkedCard({
  card,
  chat,
  decided
}: ResearchChatCardProps<'watch-parked'>): React.JSX.Element {
  const { owner, ownerName, jobs, runs } = card.data
  const [busy, setBusy] = useState<Action | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Opened again some other way: the card sits in the closed chat itself.
  const here = owner === chat.sessionId
  const host = { hostId: chat.hostId, workspaceId: chat.workspaceId }
  // Why not only the host's: it records the name the chat was given from its first message, and
  // the person may have renamed it since. Theirs wins wherever this app knows it.
  const personName = useResearchChatPersonName(chat.workspaceId, owner)
  const chatName = personName ?? ownerName

  async function act(action: Action): Promise<void> {
    setBusy(action)
    setError(null)
    try {
      const named = personName ? { ownerName: personName } : {}
      const answer = await decideResearchWatchParked(
        host,
        action === 'reopen'
          ? { owner, action, ...named }
          : { owner, action, to: chat.sessionId, ...named }
      )
      setBusy(null)
      if (!answer.ok) {
        setError(researchWatchParkedRefusalText(answer.reason))
        return
      }
      if (action === 'reopen' && !here) {
        // Back in the hub's tabs too, as the person's own reopen puts it.
        openResearchHubChatTab(host, answer.sessionId)
        if (personName) {
          // It comes back under the name the person gave it, not the one its host made up.
          void restoreResearchChatName(chat.workspaceId, answer.sessionId, personName)
        }
      }
      decided(receiptText(action, here))
    } catch (cause) {
      setBusy(null)
      setError(
        isHostUnreachableCause(cause)
          ? researchHostOfflineText()
          : translate(
              'research.chatCards.watchParked.failed',
              'That did not go through. Try again.'
            )
      )
    }
  }

  const working = translate('research.chatCards.watchParked.working', 'Working…')
  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.watchParked.label', 'Results for a closed chat')}
      at={card.at}
    >
      <div className={cn(NOTICE_CARD, 'space-y-2 p-3')} data-watch-parked={owner}>
        <p className="text-[13px] leading-snug">
          {researchWatchParkedSummary({ chat: chatName, jobs, runs, here })}
        </p>
        {here ? null : (
          <p className="text-xs text-muted-foreground">
            {translate(
              'research.chatCards.watchParked.hint',
              'Reopening sends them to that chat. Taking over moves its watches here, with what it said last.'
            )}
          </p>
        )}
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-1">
          <Button
            size="xs"
            variant="ghost"
            disabled={busy !== null}
            onClick={() =>
              decided(
                translate(
                  'research.chatCards.watchParked.dismissed',
                  'Dismissed the results kept for a closed chat'
                )
              )
            }
          >
            {translate('research.chatCards.watch.dismiss', 'Dismiss')}
          </Button>
          {here ? null : (
            <Button
              size="xs"
              variant="outline"
              disabled={busy !== null}
              onClick={() => void act('takeover')}
            >
              {busy === 'takeover'
                ? working
                : translate('research.chatCards.watchParked.takeover', 'Take over in this chat')}
            </Button>
          )}
          <Button size="xs" disabled={busy !== null} onClick={() => void act('reopen')}>
            {busy === 'reopen'
              ? working
              : here
                ? translate('research.chatCards.watchParked.sendNow', 'Send them now')
                : translate(
                    'research.chatCards.watchParked.reopen',
                    'Reopen the closed chat and send'
                  )}
          </Button>
        </div>
      </div>
    </ResearchChatCardFrame>
  )
}
