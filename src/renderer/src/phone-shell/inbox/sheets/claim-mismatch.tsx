import { useState } from 'react'
import { PencilLine } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { claimAskPrompt } from '@/features/research/chat-cards/research-chat-card-claims'
import { claimEvidenceText, claimProblemText } from '@/features/research/research-claims-summary'
import { claimTextUpdate } from '@/features/research/research-claims-text-update'
import type {
  ResearchClaimAudit,
  ResearchClaimsAuditResult
} from '../../../../../shared/research/research-harness-results'
import { updateClaimTextOnHost } from '../phone-inbox-claim-update'
import {
  getPhoneInboxHostApi,
  isHostUnreachableError,
  isMethodMissingError,
  type PhoneInboxHostApi
} from '../phone-inbox-host-api'
import type { PhoneInboxEntry } from '../phone-inbox-model'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import { PhoneInboxChatAction } from '../PhoneInboxChatAction'
import {
  notConnectedText,
  oldServerText,
  PhoneInboxActionButton,
  PhoneInboxActions,
  PhoneInboxField,
  PhoneInboxNotice,
  PhoneInboxRecordState,
  PhoneInboxWell
} from '../PhoneInboxSheetKit'
import { usePhoneInboxRecord } from '../use-phone-inbox-record'

async function loadClaim(
  api: PhoneInboxHostApi,
  entry: PhoneInboxEntry
): Promise<ResearchClaimAudit | null> {
  const { item } = entry
  const audit = await api.call<ResearchClaimsAuditResult>(entry.hostId, 'researchClaims.audit', {
    worktree: `id:${item.worktreeId}`
  })
  return item.kind === 'claim-mismatch'
    ? (audit.claims.find((claim) => claim.id === item.ref.claim) ?? null)
    : null
}

function hostFailureText(cause: unknown): string {
  return isHostUnreachableError(cause)
    ? notConnectedText()
    : isMethodMissingError(cause)
      ? oldServerText()
      : cause instanceof Error
        ? cause.message
        : String(cause)
}

/**
 * A number in the paper that its Run no longer gives. "Update text" writes the Run's value into
 * the paper on the item's server (read, rewrite one line, write only if the file is unchanged),
 * then records the claim again, bound to the hash the phone listed. "Ask the agent" opens the
 * chat with the request waiting.
 */
export function PhoneInboxClaimMismatchSheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const record = usePhoneInboxRecord(entry, loadClaim, api)
  const [updating, setUpdating] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const busy = decision.phase.name === 'busy' || updating
  if (record.status !== 'ready') {
    return <PhoneInboxRecordState record={record} />
  }
  const claim = record.data
  const update = claimTextUpdate(claim)
  const problem = claimProblemText(claim)

  async function writeRunValue(): Promise<void> {
    if (!update) {
      return
    }
    setUpdating(true)
    setFailure(null)
    const written = await updateClaimTextOnHost({
      api: api ?? getPhoneInboxHostApi(),
      hostId: entry.hostId,
      worktreeId: entry.item.worktreeId,
      claim
    }).catch((cause: unknown) => ({ ok: false as const, message: hostFailureText(cause) }))
    if (!written.ok) {
      setFailure(written.message)
      setUpdating(false)
      return
    }
    await decision.send(
      { type: 'claim-refresh' },
      translate('research.chatCards.claim.updated', 'Wrote {{value}} into the paper', {
        value: update.label
      })
    )
    setUpdating(false)
  }

  return (
    <>
      <PhoneInboxField label={translate('web.phoneInbox.claim.claimLabel', 'Claim')}>
        {claim.text}
      </PhoneInboxField>
      {problem ? (
        <PhoneInboxField label={translate('web.phoneInbox.claim.problemLabel', 'What changed')}>
          {problem}
        </PhoneInboxField>
      ) : null}
      {claim.evidence.length > 0 ? (
        <PhoneInboxWell className="space-y-1">
          {claim.evidence.map((evidence) => (
            <p
              key={`${evidence.run}:${evidence.metric}:${evidence.split ?? ''}:${evidence.role}`}
              className="text-[13px] leading-snug tabular-nums [overflow-wrap:anywhere]"
            >
              {claimEvidenceText(evidence)}
            </p>
          ))}
        </PhoneInboxWell>
      ) : null}
      {claim.location ? (
        <p className="text-[13px] leading-snug text-muted-foreground tabular-nums">
          {claim.location.line
            ? translate('web.phoneInbox.claim.place', '{{file}}, line {{line}}', {
                file: claim.location.file,
                line: claim.location.line
              })
            : claim.location.file}
        </p>
      ) : null}
      {failure ? <PhoneInboxNotice tone="danger">{failure}</PhoneInboxNotice> : null}
      <div className="space-y-3">
        {update ? (
          <PhoneInboxActions busy={busy}>
            <PhoneInboxActionButton
              variant="default"
              busy={busy}
              working={updating || decision.phase.name === 'busy'}
              onClick={() => void writeRunValue()}
            >
              {!updating ? <PencilLine aria-hidden /> : null}
              {updating
                ? translate('research.chatCards.claim.updating', 'Updating…')
                : translate('research.chatCards.claim.update', 'Update text to {{value}}', {
                    value: update.label
                  })}
            </PhoneInboxActionButton>
          </PhoneInboxActions>
        ) : null}
        <PhoneInboxChatAction
          entry={entry}
          api={api}
          busy={busy}
          variant={update ? 'outline' : 'default'}
          prompt={claimAskPrompt(claim)}
          label={translate('research.chatCards.claim.ask', 'Ask the agent')}
        />
      </div>
    </>
  )
}
