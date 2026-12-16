import { useMemo } from 'react'
import { Inbox } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { listPairedHosts } from '@/web/web-paired-hosts'
import { PhoneRow, PhoneSection } from '../PhoneListLayout'
import { usePhoneNavigation } from '../phone-navigation-store'
import { groupPhoneInbox, phoneInboxItemTitle, type PhoneInboxEntry } from './phone-inbox-model'
import { usePhoneInbox, usePhoneInboxEntries } from './phone-inbox-store'

/**
 * What Home says about the inbox. `activeReady`: the server the phone drives answered the inbox,
 * so Home's own proposal and plan rows are covered by it; until then (an older server, one that
 * is not connected, the first read) they stay.
 */
export function usePhoneInboxSummary(): { activeReady: boolean; entries: PhoneInboxEntry[] } {
  const entries = usePhoneInboxEntries()
  const reads = usePhoneInbox((state) => state.reads)
  const activeReady = useMemo(() => {
    const active = listPairedHosts().find((host) => host.active)
    return active !== undefined && reads[active.id]?.status === 'ready'
  }, [reads])
  return { activeReady, entries }
}

/** One row: how many decisions wait across the servers, opening the Inbox tab. */
export function PhoneInboxHomeRow({
  entries
}: {
  entries: readonly PhoneInboxEntry[]
}): React.JSX.Element | null {
  useTranslation()
  const selectTab = usePhoneNavigation((state) => state.selectTab)
  if (entries.length === 0) {
    return null
  }
  const [first] = groupPhoneInbox(entries).flatMap((group) => group.entries)
  return (
    <PhoneSection label={translate('web.phoneInbox.home.label', 'Inbox')}>
      <PhoneRow
        data-phone-inbox-home-row=""
        leading={<Inbox className="size-5" aria-hidden />}
        title={
          <span className="tabular-nums">
            {translate('web.phoneInbox.home.count', '{{count}} waiting for you', {
              count: entries.length
            })}
          </span>
        }
        subtitle={first ? phoneInboxItemTitle(first.item) : undefined}
        onClick={() => selectTab('inbox')}
      />
    </PhoneSection>
  )
}
