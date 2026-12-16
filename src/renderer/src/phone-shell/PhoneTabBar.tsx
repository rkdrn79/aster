import { Bot, FlaskConical, FolderOpen, House, Inbox, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { usePhoneNavigation, type PhoneTab } from './phone-navigation-store'

// Why functions: the labels are read when the bar draws, so a language change reaches them.
const TAB_LABELS: Record<PhoneTab, () => string> = {
  home: () => translate('web.phone.tab.home', 'Home'),
  inbox: () => translate('web.phoneInbox.tab', 'Inbox'),
  agents: () => translate('web.phone.tab.agents', 'Agents'),
  runs: () => 'Runs',
  files: () => translate('web.phone.tab.files', 'Files')
}

const TAB_ITEMS: { tab: PhoneTab; icon: LucideIcon }[] = [
  { tab: 'home', icon: House },
  { tab: 'inbox', icon: Inbox },
  { tab: 'agents', icon: Bot },
  { tab: 'runs', icon: FlaskConical },
  { tab: 'files', icon: FolderOpen }
]

export function phoneTabTitle(tab: PhoneTab): string {
  return TAB_LABELS[tab]()
}

/** The fixed bottom navigation; the badge counts sessions waiting on the user. */
export function PhoneTabBar({
  needsYouCount,
  inboxCount = 0
}: {
  needsYouCount: number
  /** Everything waiting on the person across the paired servers (the Inbox tab's badge). */
  inboxCount?: number
}): React.JSX.Element {
  useTranslation()
  const current = usePhoneNavigation((state) => state.tab)
  const selectTab = usePhoneNavigation((state) => state.selectTab)
  return (
    <nav
      aria-label={translate('web.phone.tab.sections', 'Sections')}
      className="flex shrink-0 border-t border-border bg-background pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
      data-phone-tab-bar=""
    >
      {TAB_ITEMS.map(({ tab, icon: Icon }) => {
        const label = phoneTabTitle(tab)
        const active = tab === current
        const badge =
          tab === 'agents' && needsYouCount > 0
            ? needsYouCount
            : tab === 'inbox' && inboxCount > 0
              ? inboxCount
              : null
        return (
          <button
            key={tab}
            type="button"
            aria-current={active ? 'page' : undefined}
            aria-label={
              badge
                ? translate('web.phone.tab.waiting', '{{label}}, {{count}} waiting for you', {
                    label,
                    count: badge
                  })
                : label
            }
            onClick={() => selectTab(tab)}
            className={cn(
              'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-2xs font-medium active:bg-accent',
              active ? 'text-foreground' : 'text-muted-foreground'
            )}
          >
            <Icon className="size-5" aria-hidden />
            {label}
            {badge ? (
              <span className="absolute top-1.5 left-[calc(50%+0.375rem)] flex h-4 min-w-4 items-center justify-center rounded-full bg-agent-question px-1 text-3xs font-semibold text-background tabular-nums">
                {badge}
              </span>
            ) : null}
          </button>
        )
      })}
    </nav>
  )
}
