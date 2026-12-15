import { useEffect, useState } from 'react'
import { Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import { PhoneInboxActionButton, PhoneInboxActions, PhoneInboxWell } from '../PhoneInboxSheetKit'

// Why a second tap: cancelling removes a queued job for good, so the first tap only asks.
const CONFIRM_MS = 4_000

function Fact({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-baseline justify-between gap-4 text-[15px]">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right tabular-nums">{children}</dd>
    </div>
  )
}

/**
 * A SLURM job waiting behind the server's GPU budget. Release lets it start; cancel removes it
 * from the queue, after a second tap. Both are bound to the hash the phone listed, so a job that
 * was already released or cancelled is refused, never done twice.
 */
export function PhoneInboxHeldJobSheet({
  entry,
  decision
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    if (!confirming) {
      return
    }
    const timer = window.setTimeout(() => setConfirming(false), CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [confirming])
  const { item } = entry
  if (item.kind !== 'held-job') {
    return <span hidden />
  }
  const busy = decision.phase.name === 'busy'
  const { jobId, gpus, server } = item.ref
  return (
    <>
      <p className="text-[15px] leading-snug">
        {translate(
          'web.phoneInbox.held.summary',
          'This job waits behind the server’s GPU budget. Release lets it start; cancel removes it from the queue.'
        )}
      </p>
      <PhoneInboxWell>
        <dl className="space-y-2">
          <Fact label={translate('web.phoneInbox.held.job', 'Job')}>{jobId}</Fact>
          <Fact label={translate('web.phoneInbox.held.gpus', 'GPUs')}>{gpus}</Fact>
          {server ? (
            <Fact label={translate('web.phoneInbox.held.server', 'Server')}>{server}</Fact>
          ) : null}
        </dl>
      </PhoneInboxWell>
      <PhoneInboxActions busy={busy}>
        <PhoneInboxActionButton
          variant={confirming ? 'destructive' : 'outline'}
          busy={busy}
          working={
            busy && decision.phase.name === 'busy' && decision.phase.action === 'held-cancel'
          }
          onClick={() => {
            if (!confirming) {
              setConfirming(true)
              return
            }
            setConfirming(false)
            void decision.send(
              { type: 'held-cancel' },
              translate('web.phoneInbox.held.cancelled', 'Cancelled job {{job}}', { job: jobId })
            )
          }}
        >
          {confirming
            ? translate('web.phoneInbox.held.cancelConfirm', 'Cancel the job?')
            : translate('web.phoneInbox.held.cancel', 'Cancel job')}
        </PhoneInboxActionButton>
        <PhoneInboxActionButton
          variant="default"
          busy={busy}
          working={
            busy && decision.phase.name === 'busy' && decision.phase.action === 'held-release'
          }
          onClick={() => {
            setConfirming(false)
            void decision.send(
              { type: 'held-release' },
              translate('web.phoneInbox.held.released', 'Released job {{job}}', { job: jobId })
            )
          }}
        >
          <Play aria-hidden />
          {translate('web.phoneInbox.held.release', 'Release')}
        </PhoneInboxActionButton>
      </PhoneInboxActions>
    </>
  )
}
