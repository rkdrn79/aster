import { AlertTriangle, ExternalLink, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { SubmissionStatus } from '../../../../shared/research/conference-deadlines'
import {
  deadlineTone,
  formatCountdown,
  formatDeadlineDate,
  formatDeadlineDateTime,
  formatDeadlineRange,
  formatMonthLabel,
  formatOpensIn,
  formatStatedTime,
  formatZoneOffset,
  type DeadlineTone
} from './research-deadline-format'
import { ResearchDeadlineStatusMenu } from './research-deadline-status-menu'
import type { DeadlineEntry, EditionStatus, TimelineStage } from './research-deadline-timeline'

const TONE_ROW: Record<DeadlineTone, string> = {
  past: 'opacity-60',
  urgent: '',
  soon: '',
  later: ''
}

const TONE_COUNTDOWN: Record<DeadlineTone, string> = {
  past: 'text-muted-foreground',
  urgent: 'text-destructive',
  soon: 'text-foreground',
  later: 'text-muted-foreground'
}

/** English words a milestone's own label may already contain, so the tag is not said twice. */
const STAGE_TAG: Partial<Record<TimelineStage, string>> = {
  review: 'review',
  rebuttal: 'rebuttal',
  notification: 'decision',
  'camera-ready': 'camera-ready',
  event: 'conference',
  other: 'other'
}

/** The tag as shown, in the UI language. */
function stageTagText(stage: TimelineStage): string | null {
  switch (stage) {
    case 'review':
      return translate('research.deadlinesPage.agenda.tagReview', 'review')
    case 'rebuttal':
      return translate('research.deadlinesPage.agenda.tagRebuttal', 'rebuttal')
    case 'notification':
      return translate('research.deadlinesPage.agenda.tagDecision', 'decision')
    case 'camera-ready':
      return translate('research.deadlinesPage.agenda.tagCameraReady', 'camera-ready')
    case 'event':
      return translate('research.deadlinesPage.agenda.tagConference', 'conference')
    case 'other':
      return translate('research.deadlinesPage.agenda.tagOther', 'other')
    case 'submission':
      return null
  }
}

function sourceLabel(source: DeadlineEntry['source']): string {
  switch (source) {
    case 'ccfddl':
      return 'ccfddl'
    case 'huggingface':
      return 'HF ai-deadlines'
    case 'custom':
      return translate('research.deadlinesPage.agenda.sourceCustom', 'added by you')
  }
}

export function deadlineRowId(entry: DeadlineEntry): string {
  return `deadline-${entry.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`
}

type Props = {
  entries: DeadlineEntry[]
  now: number
  timeZone: string
  locale: string
  highlightedKey: string | null
  saving: boolean
  /** Off while browsing every conference, where per-paper status would be noise. */
  showStatus: boolean
  statusOf: (editionId: string | null) => EditionStatus
  onStatusChange: (entry: DeadlineEntry, status: SubmissionStatus | null) => void
  onOpenLink: (url: string) => void
  onRemoveCustom: (id: string) => void
}

function groupByMonth(
  entries: DeadlineEntry[],
  timeZone: string,
  locale: string
): { label: string; entries: DeadlineEntry[] }[] {
  const groups: { label: string; entries: DeadlineEntry[] }[] = []
  for (const entry of entries) {
    const label = formatMonthLabel(entry.epochMs, entry.allDay ? 'UTC' : timeZone, locale)
    const last = groups.at(-1)
    if (last?.label === label) {
      last.entries.push(entry)
    } else {
      groups.push({ label, entries: [entry] })
    }
  }
  return groups
}

function countdown(entry: DeadlineEntry, now: number): string {
  if (entry.opensMs !== null && now < entry.opensMs) {
    return formatOpensIn(entry.opensMs, now)
  }
  return formatCountdown(entry.epochMs, now)
}

function when(entry: DeadlineEntry, timeZone: string, locale: string): string {
  if (entry.allDay) {
    return formatDeadlineDate(entry.epochMs, 'UTC', locale)
  }
  const zone = formatZoneOffset(entry.epochMs, timeZone, locale)
  return entry.opensMs !== null
    ? `${formatDeadlineRange(entry.opensMs, entry.epochMs, timeZone, locale)} ${zone}`
    : `${formatDeadlineDateTime(entry.epochMs, timeZone, locale)} ${zone}`
}

function provenance(entry: DeadlineEntry): string {
  if (entry.allDay) {
    return entry.note ?? ''
  }
  const stated = translate('research.deadlinesPage.agenda.stated', 'Stated as {{time}}', {
    time: formatStatedTime(entry.wallClock, entry.timezone)
  })
  return [
    entry.zoneRecognized
      ? stated
      : `${stated} · ${translate('research.deadlinesPage.agenda.zoneUnknown', 'zone not recognized, read as AoE')}`,
    sourceLabel(entry.source)
  ].join(' · ')
}

export function ResearchDeadlineAgenda({
  entries,
  now,
  timeZone,
  locale,
  highlightedKey,
  saving,
  showStatus,
  statusOf,
  onStatusChange,
  onOpenLink,
  onRemoveCustom
}: Props): React.JSX.Element {
  return (
    <div className="space-y-5">
      {groupByMonth(entries, timeZone, locale).map((group) => (
        <section key={group.label} aria-label={group.label}>
          <h2 className="sticky top-0 z-10 bg-background/90 py-2 text-xs font-medium text-muted-foreground backdrop-blur-sm">
            {group.label}
          </h2>
          <ol className="mt-2 space-y-2">
            {group.entries.map((entry) => {
              const tone = deadlineTone(entry.epochMs, now)
              const { link, customId, editionId } = entry
              const disputed = entry.agreement === 'disputed'
              const tagId = STAGE_TAG[entry.stage]
              const tag = stageTagText(entry.stage)
              return (
                <li
                  key={entry.key}
                  id={deadlineRowId(entry)}
                  data-current={entry.key === highlightedKey}
                  className={cn(
                    'grid grid-cols-[6.5rem_minmax(0,1fr)_auto] items-start gap-3 rounded-xl bg-card px-4 py-3 shadow-raised transition-shadow duration-(--duration-base) data-[current=true]:ring-2 data-[current=true]:ring-ring',
                    TONE_ROW[tone],
                    !entry.actionable && 'opacity-60'
                  )}
                >
                  <p
                    className={cn('pt-0.5 text-sm font-medium tabular-nums', TONE_COUNTDOWN[tone])}
                  >
                    {countdown(entry, now)}
                  </p>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {entry.title}
                      <span className="font-normal text-muted-foreground">
                        {' · '}
                        {entry.label}
                      </span>
                      {tag &&
                      tagId &&
                      !entry.label.toLowerCase().includes(tagId) &&
                      !entry.label.toLowerCase().includes(tag.toLowerCase()) ? (
                        <span className="ml-2 text-2xs text-muted-foreground">{tag}</span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-sm">{when(entry, timeZone, locale)}</p>
                    <p
                      className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"
                      title={entry.note ?? undefined}
                    >
                      {entry.zoneRecognized && !disputed ? null : (
                        <AlertTriangle
                          className="size-4 shrink-0 text-status-warning"
                          aria-hidden
                        />
                      )}
                      <span className="truncate">
                        {disputed
                          ? `${translate('research.deadlinesPage.agenda.disputed', 'Sources disagree on this date; check the call for papers')} · `
                          : ''}
                        {provenance(entry)}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {showStatus && editionId && !customId ? (
                      <ResearchDeadlineStatusMenu
                        status={statusOf(editionId)}
                        title={entry.title}
                        offerSubmit={entry.stage === 'submission'}
                        disabled={saving}
                        onChange={(status) => onStatusChange(entry, status)}
                      />
                    ) : null}
                    {link ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={translate(
                          'research.deadlinesPage.agenda.openCfp',
                          'Open {{title}} call for papers',
                          { title: entry.title }
                        )}
                        onClick={() => onOpenLink(link)}
                      >
                        <ExternalLink />
                      </Button>
                    ) : null}
                    {customId ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={translate(
                          'research.deadlinesPage.agenda.remove',
                          'Remove {{title}} {{label}}',
                          { title: entry.title, label: entry.label }
                        )}
                        onClick={() => onRemoveCustom(customId)}
                      >
                        <Trash2 />
                      </Button>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </div>
  )
}
