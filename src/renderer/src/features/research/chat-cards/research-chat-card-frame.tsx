import { translate } from '@/i18n/i18n'
import { formatUiRelativeTime } from '@/i18n/relative-time-format'

/** `just now` under a minute, else the UI language's `5 minutes ago`. */
export function researchChatCardTime(at: number, now = Date.now()): string {
  return Math.abs(now - at) < 60_000
    ? translate('research.chatCards.justNow', 'just now')
    : formatUiRelativeTime(at - now)
}

/**
 * What every card shares: a quiet line saying what is asked and when it came, then the card the
 * page already draws for the same record. The frame adds no surface of its own.
 */
export function ResearchChatCardFrame({
  label,
  at,
  evidence,
  children
}: {
  label: string
  at: number
  /** What the record behind the card has proved, as an `EvidenceChip`. */
  evidence?: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section aria-label={label} data-research-chat-card="" className="flex flex-col gap-2 py-1">
      <p className="flex items-baseline gap-2 px-1 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{label}</span>
        <span className="tabular-nums">{researchChatCardTime(at)}</span>
        {evidence}
      </p>
      {children}
    </section>
  )
}
