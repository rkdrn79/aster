import { CloudOff, FileWarning, LoaderCircle, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { phoneInboxDuration } from './phone-inbox-duration'
import { PhoneSection } from '../PhoneListLayout'
import type { PhoneInboxHostRead } from './phone-inbox-store'

export type PhoneInboxHostEntry = { hostId: string; hostName: string; read: PhoneInboxHostRead }

/** The one line an offline server leaves in the list: when the phone last heard from it. */
function lastSeenText(since: number, now: number): string {
  return now - since < 60_000
    ? translate('web.phoneInbox.list.lastSeenNow', 'Last seen just now')
    : translate('web.phoneInbox.list.lastSeen', 'Last seen {{time}} ago', {
        time: phoneInboxDuration(now - since)
      })
}

/** What a server says about its own inbox when it is not simply listing items. */
export function phoneInboxHostNotes(
  hosts: readonly PhoneInboxHostEntry[],
  now: number
): {
  key: string
  title: string
  subtitle: string | null
  icon: React.ReactNode
}[] {
  return hosts.flatMap(({ hostId, hostName, read }) => {
    switch (read.status) {
      case 'loading':
        return [
          {
            key: `${hostId}:loading`,
            title: hostName,
            subtitle: translate('web.phoneInbox.list.reading', 'Reading what is waiting…'),
            icon: (
              <LoaderCircle
                className="size-5 animate-spin motion-reduce:animate-none"
                aria-hidden
              />
            )
          }
        ]
      case 'offline':
        return [
          {
            key: `${hostId}:offline`,
            title: translate('web.phoneInbox.list.offline', '{{server}} · Server not connected', {
              server: hostName
            }),
            subtitle:
              read.lastReadyAt === null
                ? translate('web.phoneInbox.list.neverReached', 'Not reached yet')
                : lastSeenText(read.lastReadyAt, now),
            icon: <CloudOff className="size-5" aria-hidden />
          }
        ]
      case 'update-needed':
        return [
          {
            key: `${hostId}:old`,
            title: hostName,
            subtitle: translate(
              'web.phoneInbox.list.updateNeeded',
              'This server runs an older Aster. Update it from the desktop to see its inbox here.'
            ),
            icon: <FileWarning className="size-5" aria-hidden />
          }
        ]
      case 'error':
        return [
          {
            key: `${hostId}:error`,
            title: hostName,
            subtitle: read.message,
            icon: <FileWarning className="size-5" aria-hidden />
          }
        ]
      case 'ready':
        return [
          ...(read.unreadable.length > 0
            ? [
                {
                  key: `${hostId}:unreadable`,
                  title: hostName,
                  subtitle: translate(
                    'web.phoneInbox.list.unreadable',
                    '{{count}} projects could not be read',
                    {
                      count: read.unreadable.length,
                      defaultValue_one: '{{count}} project could not be read'
                    }
                  ),
                  icon: <RefreshCw className="size-5" aria-hidden />
                }
              ]
            : []),
          ...(read.skipped > 0
            ? [
                {
                  key: `${hostId}:skipped`,
                  title: hostName,
                  subtitle: translate(
                    'web.phoneInbox.list.skipped',
                    '{{count}} more need a newer Aster',
                    { count: read.skipped, defaultValue_one: '{{count}} more needs a newer Aster' }
                  ),
                  icon: <FileWarning className="size-5" aria-hidden />
                }
              ]
            : [])
        ]
    }
  })
}

/** Quiet rows for the servers that are not connected, are older than the inbox, or hold a gap. */
export function PhoneInboxHostNotes({
  hosts,
  now
}: {
  hosts: readonly PhoneInboxHostEntry[]
  now: number
}): React.JSX.Element | null {
  useTranslation()
  const notes = phoneInboxHostNotes(hosts, now)
  if (notes.length === 0) {
    return null
  }
  return (
    <PhoneSection label={translate('web.phoneInbox.list.servers', 'Servers')}>
      {notes.map((note) => (
        <div
          key={note.key}
          data-phone-inbox-host-note=""
          className="flex min-h-15 items-start gap-3 px-4 py-3 [--phone-row-inset:3.25rem]"
        >
          <span className="flex size-6 shrink-0 items-center justify-center text-muted-foreground">
            {note.icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base leading-snug font-medium">{note.title}</span>
            {note.subtitle ? (
              <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground tabular-nums">
                {note.subtitle}
              </span>
            ) : null}
          </span>
        </div>
      ))}
    </PhoneSection>
  )
}
