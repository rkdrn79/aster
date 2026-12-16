import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { phoneInboxDuration } from './phone-inbox-duration'
import { PhoneBottomSheet, PhoneSheetDescription, PhoneSheetTitle } from '../PhoneBottomSheet'
import { useDeadlineClock } from '@/features/research/use-deadline-clock'
import {
  phoneInboxItemTitle,
  phoneInboxKindLabel,
  resolvePhoneInboxTarget,
  type PhoneInboxEntry
} from './phone-inbox-model'
import { PhoneInboxSheetBody } from './sheets'
import { usePhoneInboxSheet } from './phone-inbox-sheet-store'
import {
  findPhoneInboxEntry,
  refreshPhoneInbox,
  selectPhoneInboxEntriesForOpen,
  usePhoneInbox
} from './phone-inbox-store'
import { usePhoneInboxDecision } from './use-phone-inbox-decision'
import { PhoneInboxDecisionState, PhoneInboxStaleBanner } from './PhoneInboxSheetKit'

/** "Waiting 3 h" for a record that has been asking a while, "just now" for a fresh one. */
export function phoneInboxWaitingText(at: string, now: number): string {
  const since = Date.parse(at)
  if (Number.isNaN(since) || now - since < 60_000) {
    return translate('research.chatCards.justNow', 'just now')
  }
  return translate('web.phoneInbox.waiting', 'Waiting {{time}}', {
    time: phoneInboxDuration(now - since)
  })
}

/** Opens a tapped push's item once the inbox lists it, or says nothing when it never does. */
function usePendingTarget(): void {
  const pending = usePhoneInboxSheet((state) => state.pending)
  const reads = usePhoneInbox((state) => state.reads)
  const hostNames = usePhoneInbox((state) => state.hostNames)
  useEffect(() => {
    if (!pending) {
      return
    }
    const entries = selectPhoneInboxEntriesForOpen({ reads, hostNames })
    const found = resolvePhoneInboxTarget(entries, pending)
    if (found) {
      usePhoneInboxSheet.getState().openItem(found.hostId, found.item.id)
      return
    }
    const settled = Object.values(reads).every((read) => read.status !== 'loading')
    if (Object.keys(reads).length > 0 && settled) {
      usePhoneInboxSheet.getState().clearPending()
    }
  }, [pending, reads, hostNames])
  useEffect(() => {
    if (pending) {
      void refreshPhoneInbox({ force: true })
    }
  }, [pending])
}

/** The entry the sheet shows: the live one, or the last one seen once a decision removed it. */
function useShownEntry(open: { hostId: string; itemId: string } | null): {
  entry: PhoneInboxEntry | null
  gone: boolean
} {
  const reads = usePhoneInbox((state) => state.reads)
  const hostNames = usePhoneInbox((state) => state.hostNames)
  const last = useRef<PhoneInboxEntry | null>(null)
  const live = useMemo(() => {
    if (!open) {
      return null
    }
    return (
      selectPhoneInboxEntriesForOpen({ reads, hostNames }).find(
        (entry) => entry.hostId === open.hostId && entry.item.id === open.itemId
      ) ?? null
    )
  }, [open, reads, hostNames])
  if (!open) {
    last.current = null
    return { entry: null, gone: false }
  }
  if (live) {
    last.current = live
    return { entry: live, gone: false }
  }
  const kept = last.current
  return {
    entry: kept && kept.hostId === open.hostId && kept.item.id === open.itemId ? kept : null,
    gone: true
  }
}

function SheetContents({
  entry,
  gone,
  changed,
  onReload,
  onClose
}: {
  entry: PhoneInboxEntry
  gone: boolean
  /** The server's record moved after the person opened the sheet, before any answer. */
  changed: boolean
  onReload: () => Promise<void>
  onClose: () => void
}): React.JSX.Element {
  useTranslation()
  const answering = usePhoneInboxDecision(entry)
  // Why overridden: Reload after a refused answer shows the same newer record as the changed banner.
  const decision = useMemo(() => ({ ...answering, reload: onReload }), [answering, onReload])
  const now = useDeadlineClock(30_000)
  const { item } = entry
  const done = decision.phase.name === 'done' ? decision.phase : null
  const place = [entry.hostName, item.projectName].filter(Boolean).join(' · ')
  return (
    <>
      <div className="flex shrink-0 items-start gap-2 px-4 pt-3 pb-2">
        <div className="min-w-0 flex-1 space-y-1 pt-1">
          <p className="text-[13px] leading-snug text-muted-foreground">
            {phoneInboxKindLabel(item.kind)}
          </p>
          <PhoneSheetTitle>{phoneInboxItemTitle(item)}</PhoneSheetTitle>
          <PhoneSheetDescription className="truncate tabular-nums">
            {[place, phoneInboxWaitingText(item.at, now)].filter(Boolean).join(' · ')}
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
      <div
        className="scrollbar-sleek min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pt-2 pb-4"
        data-phone-inbox-sheet-body={item.kind}
      >
        {done ? (
          <div role="status" className="space-y-4">
            <p className="flex items-start gap-2 text-[15px] leading-snug">
              <Check className="mt-0.5 size-4 shrink-0 text-status-success" aria-hidden />
              <span>{done.receipt ?? translate('web.phoneInbox.recorded', 'Recorded')}</span>
            </p>
            <Button className="h-11 w-full" variant="outline" onClick={onClose}>
              {translate('web.phoneInbox.done', 'Done')}
            </Button>
          </div>
        ) : gone ? (
          <div role="status" className="space-y-4">
            <p className="text-[15px] leading-snug text-muted-foreground">
              {translate(
                'web.phoneInbox.gone',
                'It is no longer waiting. It was decided somewhere else, or the server dropped it.'
              )}
            </p>
            <Button className="h-11 w-full" variant="outline" onClick={onClose}>
              {translate('web.phoneInbox.close', 'Close')}
            </Button>
          </div>
        ) : changed || decision.phase.name === 'stale' ? (
          // Why no body: it shows the record as opened, and an answer to it would be refused again.
          <PhoneInboxStaleBanner onReload={() => void onReload()} />
        ) : (
          <>
            <PhoneInboxSheetBody entry={entry} decision={decision} />
            <PhoneInboxDecisionState decision={decision} />
          </>
        )}
      </div>
    </>
  )
}

/**
 * The compact decision sheet, a bottom sheet over whatever screen is up. It follows its item
 * through each refresh, so a decision elsewhere or a rewritten record shows up in it; after the
 * person's own answer it keeps the receipt until closed.
 */
export function PhoneInboxSheet(): React.JSX.Element {
  usePendingTarget()
  const open = usePhoneInboxSheet((state) => state.open)
  const close = usePhoneInboxSheet((state) => state.close)
  const { entry, gone } = useShownEntry(open)
  return (
    <PhoneBottomSheet
      open={entry !== null}
      onOpenChange={(next) => (next ? undefined : close())}
      data-phone-inbox-sheet=""
    >
      {entry ? (
        // Why keyed by the item: a different item starts from what it looks like now.
        <SheetForItem
          key={`${entry.hostId}\0${entry.item.id}`}
          live={entry}
          gone={gone}
          onClose={close}
        />
      ) : null}
    </PhoneBottomSheet>
  )
}

/**
 * Holds the record as the person opened it. A refresh that brings a different hash does not swap
 * what they are reading under their thumb: the sheet says it changed, and Reload shows the new
 * one, which every answer is then bound to.
 */
function SheetForItem({
  live,
  gone,
  onClose
}: {
  live: PhoneInboxEntry
  gone: boolean
  onClose: () => void
}): React.JSX.Element {
  const [seen, setSeen] = useState(live)
  const changed = !gone && live.item.contentHash !== seen.item.contentHash
  const reload = async (): Promise<void> => {
    await refreshPhoneInbox({ force: true })
    const latest = findPhoneInboxEntry(usePhoneInbox.getState(), live.hostId, live.item.id)
    setSeen(latest ?? live)
  }
  return (
    <SheetContents
      // Why keyed by the hash: a reloaded record starts a fresh decision state.
      key={seen.item.contentHash}
      entry={seen}
      gone={gone}
      changed={changed}
      onReload={reload}
      onClose={onClose}
    />
  )
}
