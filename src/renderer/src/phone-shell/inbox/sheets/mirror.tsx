import { useId, useMemo, useState } from 'react'
import { Check, Server, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { researchErrorText } from '@/features/research/research-error-text'
import { mirrorReceiptText } from '@/features/research/chat-cards/research-chat-card-mirror'
import type { ResearchMirrorForm } from '@/features/research/research-mirror-registration'
import type { ResearchMirrorListing } from '../../../../../shared/research/research-mirror'
import { openPhoneServersSheet } from '../../hosts/phone-hosts-sheet-store'
import { getPhoneInboxHostApi, type PhoneInboxHostApi } from '../phone-inbox-host-api'
import type { PhoneInboxEntry } from '../phone-inbox-model'
import {
  phoneMirrorFormProblems,
  registerPhoneMirror,
  resolvePhoneMirrorTarget
} from '../phone-inbox-mirror-register'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import { usePhoneInboxSheet } from '../phone-inbox-sheet-store'
import {
  PhoneInboxActionButton,
  PhoneInboxActions,
  PhoneInboxNotice,
  PhoneInboxRecordState
} from '../PhoneInboxSheetKit'
import { usePhoneInboxRecord } from '../use-phone-inbox-record'
import { loadInboxProposal } from './phone-inbox-sheet-records'

/** The proposal behind the item, and the mirror this project already has on the target, if any. */
async function loadMirrorState(api: PhoneInboxHostApi, entry: PhoneInboxEntry) {
  const proposal = await loadInboxProposal(api, entry)
  if (!proposal?.mirror) {
    return proposal ? { proposal, existing: null } : null
  }
  const request = proposal.mirror
  // Why listed: a registration made before a reload must not be made twice.
  const existing = await api
    .call<{ mirrors?: ResearchMirrorListing[] }>(entry.hostId, 'researchMirror.list', {})
    .then(
      (list) =>
        (list.mirrors ?? []).find(
          (mirror) =>
            mirror.role === 'home' &&
            mirror.project.homePath === request.project.homePath &&
            mirror.target.label.trim().toLowerCase() === request.server.trim().toLowerCase()
        ) ?? null
    )
    .catch(() => null)
  return { proposal, existing }
}

/**
 * A Run an agent sends to a server this project has no mirror on. The person registers it here,
 * with the folder and caps: admit on the target, adopt on the home server, and only then approve
 * (the host refuses an approval while no mirror is registered). A server this phone is not paired
 * with is paired first; this sheet never offers a plain Approve.
 */
export function PhoneInboxMirrorSheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const record = usePhoneInboxRecord(entry, loadMirrorState, api)
  if (record.status !== 'ready') {
    return <PhoneInboxRecordState record={record} />
  }
  const { proposal, existing } = record.data
  const request = proposal.mirror
  if (!request) {
    return (
      <PhoneInboxNotice tone="neutral">
        {translate(
          'web.phoneInbox.mirror.none',
          'This proposal no longer asks for a mirror. It was decided somewhere else, or its request changed.'
        )}
      </PhoneInboxNotice>
    )
  }
  return (
    <MirrorForm
      entry={entry}
      decision={decision}
      api={api}
      proposal={proposal}
      request={request}
      alreadyRegistered={existing !== null}
    />
  )
}

type LoadedMirror = NonNullable<Awaited<ReturnType<typeof loadMirrorState>>>

function MirrorForm({
  entry,
  decision,
  api,
  proposal,
  request,
  alreadyRegistered
}: PhoneInboxBodyProps & {
  proposal: LoadedMirror['proposal']
  request: NonNullable<LoadedMirror['proposal']['mirror']>
  alreadyRegistered: boolean
}): React.JSX.Element {
  const host = api ?? getPhoneInboxHostApi()
  const [form, setForm] = useState<ResearchMirrorForm>({
    base: request.base ?? '',
    maxGpus: '',
    maxHours: ''
  })
  const [chosen, setChosen] = useState<string | null>(null)
  const [attempted, setAttempted] = useState(false)
  const [registering, setRegistering] = useState(false)
  // Why kept: once both servers hold the mirror, a failed approval retries without a second one.
  const [registered, setRegistered] = useState(alreadyRegistered)
  const [finished, setFinished] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const target = useMemo(
    () => resolvePhoneMirrorTarget(entry, request, host.hosts(), chosen),
    [entry, request, host, chosen]
  )
  const problems = phoneMirrorFormProblems(form)
  const shown = attempted || form.base.trim() ? problems : { ...problems, base: undefined }
  const busy = registering || decision.phase.name === 'busy'
  const approved = proposal.state === 'approved'
  const receipt = mirrorReceiptText(proposal, request)

  async function register(): Promise<void> {
    if (busy || target.status !== 'ready') {
      return
    }
    setAttempted(true)
    if (!registered && Object.keys(problems).length > 0) {
      return
    }
    setError(null)
    if (!registered) {
      setRegistering(true)
      try {
        await registerPhoneMirror({ api: host, entry, request, target: target.target, form })
        setRegistered(true)
      } catch (cause) {
        setError(researchErrorText(cause))
        setRegistering(false)
        return
      }
      setRegistering(false)
    }
    if (approved) {
      // Why no approval: it was approved before hosts refused that; the registration was the missing half.
      setFinished(receipt)
      return
    }
    await decision.send({ type: 'proposal', decision: 'approved', note: null }, receipt)
  }

  if (finished) {
    return (
      <div role="status" className="space-y-4">
        <p className="flex items-start gap-2 text-[15px] leading-snug">
          <Check className="mt-0.5 size-4 shrink-0 text-status-success" aria-hidden />
          <span>{finished}</span>
        </p>
        <Button
          className="h-11 w-full"
          variant="outline"
          onClick={() => usePhoneInboxSheet.getState().close()}
        >
          {translate('web.phoneInbox.done', 'Done')}
        </Button>
      </div>
    )
  }

  const home = request.home ?? entry.hostName
  return (
    <>
      <p className="text-[15px] leading-snug">
        {translate(
          'research.chatCards.mirror.question',
          'Let “{{project}}” on {{home}} send Runs to {{server}}?',
          { project: request.project.name, home, server: request.server }
        )}
      </p>
      <p className="text-[13px] leading-snug text-muted-foreground">
        {translate(
          'research.chatCards.mirror.explain',
          "Approve once. {{server}} then accepts only this project's Runs, only inside the folder below, through your own relay, also while this computer is off.",
          { server: request.server }
        )}
      </p>
      {target.status === 'pair-first' ? (
        <PairFirst server={request.server} />
      ) : (
        <>
          {target.status === 'choose' ? (
            <TargetChooser
              server={request.server}
              candidates={target.candidates}
              value={chosen}
              onChange={setChosen}
            />
          ) : null}
          {registered ? (
            <PhoneInboxNotice tone="neutral">
              {translate(
                'web.phoneInbox.mirror.registered',
                'The mirror is registered on both servers. Approve to let the Run go.'
              )}
            </PhoneInboxNotice>
          ) : (
            <>
              <FormField
                label={translate('research.chatCards.mirror.folder', 'Folder on {{server}}', {
                  server: request.server
                })}
                problem={shown.base}
                mono
              >
                {(id) => (
                  <Input
                    id={id}
                    className="h-11"
                    value={form.base}
                    placeholder="/data/you/aster"
                    spellCheck={false}
                    autoComplete="off"
                    autoCapitalize="off"
                    disabled={busy}
                    onChange={(event) => setForm({ ...form, base: event.target.value })}
                  />
                )}
              </FormField>
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  label={translate('research.chatCards.mirror.maxGpus', 'Max GPUs')}
                  problem={shown.maxGpus}
                  figures
                >
                  {(id) => (
                    <Input
                      id={id}
                      className="h-11"
                      inputMode="numeric"
                      value={form.maxGpus}
                      placeholder={translate('research.chatCards.mirror.noLimit', 'No limit')}
                      disabled={busy}
                      onChange={(event) => setForm({ ...form, maxGpus: event.target.value })}
                    />
                  )}
                </FormField>
                <FormField
                  label={translate('research.chatCards.mirror.maxHours', 'Max hours')}
                  problem={shown.maxHours}
                  figures
                >
                  {(id) => (
                    <Input
                      id={id}
                      className="h-11"
                      inputMode="numeric"
                      value={form.maxHours}
                      placeholder={translate('research.chatCards.mirror.noLimit', 'No limit')}
                      disabled={busy}
                      onChange={(event) => setForm({ ...form, maxHours: event.target.value })}
                    />
                  )}
                </FormField>
              </div>
            </>
          )}
          {error ? <PhoneInboxNotice tone="danger">{error}</PhoneInboxNotice> : null}
          <PhoneInboxActions busy={busy}>
            {proposal.state === 'pending' ? (
              <PhoneInboxActionButton
                busy={busy}
                onClick={() =>
                  void decision.send({ type: 'proposal', decision: 'rejected', note: null }, () =>
                    translate(
                      'research.chatCards.mirror.declined',
                      'Declined a mirror on {{server}}',
                      {
                        server: request.server
                      }
                    )
                  )
                }
              >
                <X aria-hidden />
                {translate('research.chatCards.mirror.decline', 'Decline')}
              </PhoneInboxActionButton>
            ) : null}
            <PhoneInboxActionButton
              variant="default"
              busy={busy}
              working={registering}
              disabled={target.status !== 'ready'}
              onClick={() => void register()}
            >
              <Check aria-hidden />
              {registered
                ? translate('web.phoneInbox.mirror.approve', 'Approve')
                : translate('research.chatCards.mirror.register', 'Register')}
            </PhoneInboxActionButton>
          </PhoneInboxActions>
        </>
      )}
    </>
  )
}

function PairFirst({ server }: { server: string }): React.JSX.Element {
  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted px-3 py-3">
      <p className="text-[15px] leading-snug font-medium">
        {translate('web.phoneInbox.mirror.pairFirst', 'Pair {{server}} first', { server })}
      </p>
      <p className="text-[13px] leading-snug text-muted-foreground">
        {translate(
          'web.phoneInbox.mirror.pairFirstHint',
          'Registering a mirror needs this phone paired with both servers. Pair {{server}} from its link, then come back here.',
          { server }
        )}
      </p>
      <Button
        className="h-11 w-full"
        variant="outline"
        onClick={() => {
          usePhoneInboxSheet.getState().close()
          openPhoneServersSheet()
        }}
      >
        <Server aria-hidden />
        {translate('web.phoneInbox.mirror.openServers', 'Open Servers')}
      </Button>
    </div>
  )
}

function TargetChooser({
  server,
  candidates,
  value,
  onChange
}: {
  server: string
  candidates: { id: string; name: string }[]
  value: string | null
  onChange: (id: string | null) => void
}): React.JSX.Element {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[13px] text-muted-foreground">
        {translate('web.phoneInbox.mirror.which', 'Which paired server is “{{server}}”?', {
          server
        })}
      </label>
      <select
        id={id}
        className="h-11 w-full rounded-lg border border-border bg-background px-3 text-base text-foreground"
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">{translate('web.phoneInbox.mirror.choose', 'Choose a server')}</option>
        {candidates.map((candidate) => (
          <option key={candidate.id} value={candidate.id}>
            {candidate.name}
          </option>
        ))}
      </select>
    </div>
  )
}

function FormField({
  label,
  problem,
  mono = false,
  figures = false,
  children
}: {
  label: string
  problem: string | undefined
  mono?: boolean
  /** A number field: its figures line up. */
  figures?: boolean
  children: (id: string) => React.ReactNode
}): React.JSX.Element {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[13px] text-muted-foreground">
        {label}
      </label>
      <div className={mono ? 'font-mono' : figures ? 'tabular-nums' : undefined}>
        {children(id)}
      </div>
      {problem ? (
        <p role="alert" className="text-[13px] leading-snug text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  )
}
