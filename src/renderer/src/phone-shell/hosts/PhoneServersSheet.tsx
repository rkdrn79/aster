import { useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { PhoneBottomSheet, PhoneSheetDescription, PhoneSheetTitle } from '../PhoneBottomSheet'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { forgetPairedHost, switchActivePairedHost } from '@/web/web-paired-hosts'
import { phoneHostConnectionLabel, type PhoneHostRow } from './phone-hosts-model'
import { usePhoneServersSheet } from './phone-hosts-sheet-store'
import { PhoneAddServerForm } from './PhoneAddServerForm'
import { usePhonePairedHosts } from './use-phone-paired-hosts'

const DOT: Record<PhoneHostRow['connection'], string> = {
  connected: 'bg-status-success',
  connecting: 'bg-status-warning',
  offline: 'bg-destructive',
  revoked: 'bg-destructive'
}

function reloadPage(): void {
  window.location.reload()
}

function ServerRow({ row }: { row: PhoneHostRow }): React.JSX.Element {
  useTranslation()
  const [confirmForget, setConfirmForget] = useState(false)
  return (
    <li
      className="space-y-3 px-4 py-3"
      data-phone-server={row.id}
      data-active={row.active || undefined}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cn('mt-2 size-2 shrink-0 rounded-full', DOT[row.connection])}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base leading-snug font-medium">{row.name}</p>
          <p className="truncate text-[13px] leading-snug text-muted-foreground tabular-nums">
            {[phoneHostConnectionLabel(row.connection), row.endpoint].filter(Boolean).join(' · ')}
          </p>
        </div>
        {row.active ? (
          <span className="shrink-0 pt-0.5 text-[13px] text-muted-foreground">
            {translate('web.phoneHosts.inUse', 'In use')}
          </span>
        ) : null}
      </div>
      {confirmForget ? (
        <div className="space-y-3 rounded-lg border border-border bg-muted px-3 py-3">
          <p className="text-[13px] leading-snug">
            {translate(
              'web.phoneHosts.forgetHint',
              'This phone stops using {{name}}. The server still lists this phone until you remove it there.',
              { name: row.name }
            )}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Button className="h-11" variant="outline" onClick={() => setConfirmForget(false)}>
              {translate('web.phoneHosts.keep', 'Keep it')}
            </Button>
            <Button
              className="h-11"
              variant="destructive"
              onClick={() => forgetPairedHost(row.id, reloadPage)}
            >
              {translate('web.phoneHosts.forgetConfirm', 'Forget it')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid auto-cols-fr grid-flow-col gap-3">
          {row.active ? null : (
            <Button
              className="h-11"
              variant="outline"
              onClick={() => switchActivePairedHost(row.id, reloadPage)}
            >
              {translate('web.phoneHosts.use', 'Use this server')}
            </Button>
          )}
          <Button className="h-11" variant="ghost" onClick={() => setConfirmForget(true)}>
            {translate('web.phoneHosts.forget', 'Forget')}
          </Button>
        </div>
      )}
    </li>
  )
}

function ServersBody({ onClose }: { onClose: () => void }): React.JSX.Element {
  useTranslation()
  const rows = usePhonePairedHosts()
  const [added, setAdded] = useState<string | null>(null)
  return (
    <>
      <div className="flex shrink-0 items-start gap-2 px-4 pt-3 pb-2">
        <div className="min-w-0 flex-1 space-y-1 pt-1">
          <PhoneSheetTitle>{translate('web.phoneHosts.title', 'Servers')}</PhoneSheetTitle>
          <PhoneSheetDescription>
            {translate(
              'web.phoneHosts.description',
              'The Inbox reads every server at once. One server is in use for chats, files and Runs.'
            )}
          </PhoneSheetDescription>
        </div>
        <Button
          variant="quiet"
          size="icon-lg"
          className="size-11 shrink-0"
          aria-label={translate('web.phoneInbox.close', 'Close')}
          onClick={onClose}
        >
          <X aria-hidden />
        </Button>
      </div>
      <div className="scrollbar-sleek min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pt-2 pb-4">
        <ul className="overflow-hidden rounded-xl border border-border bg-card [&>li+li]:border-t [&>li+li]:border-border">
          {rows.map((row) => (
            <ServerRow key={row.id} row={row} />
          ))}
        </ul>
        <section
          className="space-y-3"
          aria-label={translate('web.phoneHosts.addTitle', 'Add a server')}
        >
          <h3 className="text-[13px] font-medium text-muted-foreground">
            {translate('web.phoneHosts.addTitle', 'Add a server')}
          </h3>
          {added ? (
            <p role="status" className="text-[13px] leading-snug text-muted-foreground">
              {translate('web.phoneHosts.added', 'Paired {{name}}', { name: added })}
            </p>
          ) : null}
          <PhoneAddServerForm
            onAdded={({ name, reloadNeeded }) => {
              setAdded(name)
              if (reloadNeeded) {
                reloadPage()
              }
            }}
          />
        </section>
      </div>
    </>
  )
}

/** Every server this phone is paired with, which one is in use, and a form to pair another. */
export function PhoneServersSheet(): React.JSX.Element {
  const open = usePhoneServersSheet((state) => state.open)
  const setOpen = usePhoneServersSheet((state) => state.setOpen)
  return (
    <PhoneBottomSheet open={open} onOpenChange={setOpen} data-phone-servers-sheet="">
      {open ? <ServersBody onClose={() => setOpen(false)} /> : null}
    </PhoneBottomSheet>
  )
}
