import {
  ArrowLeftRight,
  BellOff,
  Brain,
  ClipboardList,
  CloudOff,
  FileText,
  FlaskConical,
  Hash,
  MessageSquareOff,
  Pause,
  Quote,
  Server,
  TriangleAlert,
  Workflow,
  type LucideIcon
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchInboxItemKind } from '../../../../shared/research/research-inbox'
import {
  phoneInboxItemTitle,
  phoneInboxKindLabel,
  phoneInboxPlace,
  type PhoneInboxEntry
} from './phone-inbox-model'
import { phoneInboxWaitingText } from './PhoneInboxSheet'

const KIND_ICONS: Record<ResearchInboxItemKind, LucideIcon> = {
  proposal: FlaskConical,
  placement: Server,
  mirror: ArrowLeftRight,
  plan: ClipboardList,
  memory: Brain,
  'graph-node': Workflow,
  'graph-stuck': Workflow,
  'claim-mismatch': Quote,
  'claim-unbacked': Hash,
  skeleton: FileText,
  'watch-failure': BellOff,
  'watch-parked': MessageSquareOff,
  escalation: TriangleAlert,
  'held-job': Pause,
  'remote-run-paused': CloudOff
}

/**
 * One thing waiting on the person: what it is, what it says, where it belongs and how long it has
 * waited. The whole row opens its decision sheet. An urgent one carries a small dot and says so
 * to a screen reader; nothing else about the row changes.
 */
export function PhoneInboxRow({
  entry,
  context,
  now,
  onOpen
}: {
  entry: PhoneInboxEntry
  context: { showHost: boolean; showProject: boolean }
  now: number
  onOpen: () => void
}): React.JSX.Element {
  useTranslation()
  const { item } = entry
  const Icon = KIND_ICONS[item.kind]
  const place = phoneInboxPlace(entry, context)
  return (
    <button
      type="button"
      data-phone-inbox-row={item.kind}
      data-urgency={item.urgency}
      onClick={onOpen}
      className={cn(
        'flex min-h-15 w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-accent',
        '[--phone-row-inset:3.25rem]'
      )}
    >
      <span className="flex size-6 shrink-0 items-center justify-center text-muted-foreground">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 block text-base leading-snug font-medium">
          {phoneInboxItemTitle(item)}
        </span>
        <span className="mt-0.5 block truncate text-[13px] leading-snug text-muted-foreground tabular-nums">
          {[phoneInboxKindLabel(item.kind), phoneInboxWaitingText(item.at, now)].join(' · ')}
        </span>
        {place ? (
          <span className="block truncate text-[13px] leading-snug text-muted-foreground">
            {place}
          </span>
        ) : null}
      </span>
      {item.urgency === 'high' ? (
        <span className="flex shrink-0 items-center">
          <span aria-hidden className="size-2 rounded-full bg-status-warning" />
          <span className="sr-only">
            {translate('web.phoneInbox.list.urgent', 'Needs you now')}
          </span>
        </span>
      ) : null}
    </button>
  )
}
