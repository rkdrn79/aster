import { useMemo } from 'react'
import { CircleCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { useDeadlineClock } from '@/features/research/use-deadline-clock'
import {
  PhoneEmptyState,
  PhoneScrollBody,
  PhoneSection,
  PhoneSectionNote
} from '../PhoneListLayout'
import { groupPhoneInbox, phoneInboxContext, type PhoneInboxGroupKey } from './phone-inbox-model'
import { usePhoneInboxSheet } from './phone-inbox-sheet-store'
import { usePhoneInbox, usePhoneInboxEntries } from './phone-inbox-store'
import { PhoneInboxHostNotes, type PhoneInboxHostEntry } from './PhoneInboxHostNotes'
import { PhoneInboxRow } from './PhoneInboxRow'

function groupLabel(key: PhoneInboxGroupKey): string {
  return key === 'now'
    ? translate('web.phoneInbox.list.now', 'Needs you now')
    : translate('web.phoneInbox.list.waiting', 'Waiting for you')
}

/**
 * Everything waiting on the person, across projects and servers, in one list: what needs them
 * now first, then the rest, the one that has waited longest on top. A server that is down, older
 * than the inbox or unable to read a project says so in a quiet row below, never as an empty list.
 */
export function PhoneInboxScreen(): React.JSX.Element {
  useTranslation()
  const entries = usePhoneInboxEntries()
  const reads = usePhoneInbox((state) => state.reads)
  const hostNames = usePhoneInbox((state) => state.hostNames)
  const now = useDeadlineClock(30_000)
  const groups = useMemo(() => groupPhoneInbox(entries), [entries])
  const context = phoneInboxContext(entries)
  const hosts = useMemo<PhoneInboxHostEntry[]>(
    () =>
      Object.keys(hostNames).flatMap((hostId) =>
        reads[hostId] ? [{ hostId, hostName: hostNames[hostId], read: reads[hostId] }] : []
      ),
    [reads, hostNames]
  )
  const allAnswered = hosts.length > 0 && hosts.every((host) => host.read.status === 'ready')
  const noneAnswered = !hosts.some((host) => host.read.status === 'ready')
  const open = (hostId: string, itemId: string): void =>
    usePhoneInboxSheet.getState().openItem(hostId, itemId)

  return (
    <PhoneScrollBody>
      <div data-phone-inbox-list="">
        {groups.map((group) => (
          <PhoneSection key={group.key} label={groupLabel(group.key)}>
            {group.entries.map((entry) => (
              <PhoneInboxRow
                key={`${entry.hostId}\0${entry.item.id}`}
                entry={entry}
                context={context}
                now={now}
                onOpen={() => open(entry.hostId, entry.item.id)}
              />
            ))}
          </PhoneSection>
        ))}
        {entries.length === 0 && allAnswered ? (
          <PhoneEmptyState
            icon={CircleCheck}
            title={translate('web.phoneInbox.list.empty', 'Nothing waiting for you')}
          >
            {translate(
              'web.phoneInbox.list.emptyHint',
              'Proposals, plans and other decisions show up here as agents ask for them.'
            )}
          </PhoneEmptyState>
        ) : null}
        {entries.length === 0 && !allAnswered && !noneAnswered ? (
          <PhoneSection>
            <PhoneSectionNote>
              {translate(
                'web.phoneInbox.list.emptyAnswered',
                'Nothing is waiting on the servers that answered.'
              )}
            </PhoneSectionNote>
          </PhoneSection>
        ) : null}
        {hosts.length === 0 ? (
          <PhoneSection>
            <PhoneSectionNote>
              {translate('web.phoneInbox.list.reading', 'Reading what is waiting…')}
            </PhoneSectionNote>
          </PhoneSection>
        ) : null}
        <PhoneInboxHostNotes hosts={hosts} now={now} />
      </div>
    </PhoneScrollBody>
  )
}
