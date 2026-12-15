import { CircleAlert, LoaderCircle, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { PhoneInboxRecord } from './use-phone-inbox-record'
import type { PhoneInboxDecision } from './use-phone-inbox-decision'

// The few pieces every decision sheet is built from. Touch targets are 44 px or more, controls
// are 10 px rounded rectangles (never pills), figures are tabular and weights are 400 and 500.

/** A labelled value in a sheet: a quiet label over the text it names. */
export function PhoneInboxField({
  label,
  children,
  mono = false
}: {
  label: string
  children: React.ReactNode
  mono?: boolean
}): React.JSX.Element {
  return (
    <div className="space-y-1">
      <p className="text-[13px] leading-snug text-muted-foreground">{label}</p>
      <div
        className={cn(
          'text-[15px] leading-snug break-words whitespace-pre-line',
          mono && 'font-mono text-[13px] [overflow-wrap:anywhere]'
        )}
      >
        {children}
      </div>
    </div>
  )
}

/** A block of the sheet's facts on a recessed surface, e.g. a command or a server comparison. */
export function PhoneInboxWell({
  children,
  className
}: {
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <div className={cn('rounded-lg border border-border bg-editor-surface px-3 py-2.5', className)}>
      {children}
    </div>
  )
}

/** The buttons of a sheet, one row of equal 44 px targets; a lone button takes the row. */
export function PhoneInboxActions({
  children,
  busy = false
}: {
  children: React.ReactNode
  busy?: boolean
}): React.JSX.Element {
  return (
    <div
      className="grid auto-cols-fr grid-flow-col gap-3 [&>button]:h-11"
      aria-busy={busy}
      role="group"
    >
      {children}
    </div>
  )
}

/** A sheet action that shows its own progress and stays disabled while any answer is in flight. */
export function PhoneInboxActionButton({
  busy,
  working,
  disabled,
  variant = 'outline',
  onClick,
  children
}: {
  /** Any answer is in flight, so no button takes a second tap. */
  busy: boolean
  /** This button's own answer is the one in flight. */
  working?: boolean
  disabled?: boolean
  variant?: 'default' | 'outline' | 'destructive' | 'ghost'
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Button variant={variant} disabled={busy || disabled} onClick={onClick}>
      {working ? (
        <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden />
      ) : null}
      {children}
    </Button>
  )
}

/** What a sheet says while its record loads, or when it cannot be read. */
export function PhoneInboxRecordState({
  record
}: {
  record: PhoneInboxRecord<unknown>
}): React.JSX.Element | null {
  useTranslation()
  switch (record.status) {
    case 'ready':
      return null
    case 'loading':
      return (
        <p role="status" className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
          {translate('web.phoneInbox.reading', 'Reading it from the server…')}
        </p>
      )
    case 'missing':
      return (
        <PhoneInboxNotice tone="neutral">
          {translate(
            'web.phoneInbox.recordGone',
            'It is no longer waiting on the server. Close this and look again in a moment.'
          )}
        </PhoneInboxNotice>
      )
    case 'unreachable':
      return <PhoneInboxNotice tone="neutral">{notConnectedText()}</PhoneInboxNotice>
    case 'old-server':
      return <PhoneInboxNotice tone="neutral">{oldServerText()}</PhoneInboxNotice>
    case 'error':
      return <PhoneInboxNotice tone="danger">{record.message}</PhoneInboxNotice>
  }
}

export function notConnectedText(): string {
  return translate(
    'web.phoneInbox.notConnected',
    'Server not connected. Nothing was sent; try again when it is back.'
  )
}

export function oldServerText(): string {
  return translate(
    'web.phoneInbox.oldServer',
    'This server runs an older Aster. Update it from the desktop to decide this here.'
  )
}

export function PhoneInboxNotice({
  tone,
  children
}: {
  tone: 'neutral' | 'danger'
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <p
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 text-[13px] leading-snug',
        tone === 'danger' ? 'text-destructive' : 'text-muted-foreground'
      )}
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0">{children}</span>
    </p>
  )
}

/**
 * "This changed since you opened it", with Reload. Shown when the server refused an answer
 * because the record moved, and when a refresh showed the record moved before any answer.
 */
export function PhoneInboxStaleBanner({ onReload }: { onReload: () => void }): React.JSX.Element {
  useTranslation()
  return (
    <div
      role="alert"
      data-phone-inbox-stale=""
      className="space-y-3 rounded-lg border border-border bg-muted px-3 py-3"
    >
      <p className="text-[15px] leading-snug font-medium">
        {translate('web.phoneInbox.stale', 'This changed since you opened it')}
      </p>
      <p className="text-[13px] leading-snug text-muted-foreground">
        {translate(
          'web.phoneInbox.staleHint',
          'Nothing was recorded. Reload to read the current version, then decide again.'
        )}
      </p>
      <Button className="h-11 w-full" variant="outline" onClick={onReload}>
        <RefreshCw aria-hidden />
        {translate('web.phoneInbox.reload', 'Reload')}
      </Button>
    </div>
  )
}

/**
 * The state of the answer under the actions: the stale-record banner with its Reload, a server
 * that was not connected, an old server, or a refusal. Nothing while idle, busy or done.
 */
export function PhoneInboxDecisionState({
  decision
}: {
  decision: PhoneInboxDecision
}): React.JSX.Element | null {
  useTranslation()
  const { phase } = decision
  switch (phase.name) {
    case 'stale':
      return <PhoneInboxStaleBanner onReload={() => void decision.reload()} />
    case 'unreachable':
      return <PhoneInboxNotice tone="neutral">{notConnectedText()}</PhoneInboxNotice>
    case 'old-server':
      return <PhoneInboxNotice tone="neutral">{oldServerText()}</PhoneInboxNotice>
    case 'refused':
      return <PhoneInboxNotice tone="danger">{phase.message}</PhoneInboxNotice>
    case 'idle':
    case 'busy':
    case 'done':
      return null
  }
}
