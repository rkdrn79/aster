import { useState } from 'react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchMemoryReason } from '../../../../../shared/research/research-memory'
import { ResearchMemoryDecision } from '../ResearchMemoryDecision'
import { decideResearchMemory } from '../research-memory-actions'
import { memoryReceiptText } from '../research-memory-labels'
import { ResearchMemoryFlags, ResearchMemoryMeta } from '../research-memory-record-view'
import { NOTICE_CARD } from '../research-surface-classes'
import { ResearchChatCardFrame } from './research-chat-card-frame'
import type { ResearchChatCardProps } from './research-chat-card-types'

/**
 * "Remember this?": a claim or decision an agent proposed for the project's memory. Approving,
 * rejecting and deferring write through the harness as the person; nothing is sent to the agent.
 */
export function ResearchChatMemoryCard({
  card,
  chat,
  decided
}: ResearchChatCardProps<'memory'>): React.JSX.Element {
  const { record, replaced } = card.data
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function decide(
    decision: 'approved' | 'rejected' | 'deferred',
    reason: ResearchMemoryReason | null
  ): Promise<void> {
    setBusy(true)
    setError(null)
    const failure = await decideResearchMemory(chat, record, decision, reason)
    setBusy(false)
    if (failure) {
      setError(failure)
      return
    }
    decided(memoryReceiptText(record, decision))
  }

  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.memory.label', 'Remember this?')}
      at={card.at}
    >
      <div className={cn(NOTICE_CARD, 'space-y-2 p-3')}>
        <p className="line-clamp-4 text-[13px] leading-snug">{record.summary}</p>
        <ResearchMemoryMeta record={record} />
        {replaced ? (
          <p className="line-clamp-2 text-xs text-muted-foreground">
            {translate('research.chatCards.memory.replaces', 'Replaces: {{summary}}', {
              summary: replaced.summary
            })}
          </p>
        ) : null}
        <ResearchMemoryFlags record={record} />
        <ResearchMemoryDecision busy={busy} onDecide={(d, r) => void decide(d, r)} />
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </ResearchChatCardFrame>
  )
}
