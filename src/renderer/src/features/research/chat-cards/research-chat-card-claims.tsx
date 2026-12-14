import { useState } from 'react'
import { MessageSquareText, PencilLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchClaimAudit } from '../../../../../shared/research/research-harness-results'
import { EvidenceChip } from '../EvidenceChip'
import { updateClaimText } from '../research-claims-apply'
import { claimEvidenceText, claimProblemText, texNumberText } from '../research-claims-summary'
import { claimTextUpdate } from '../research-claims-text-update'
import { NOTICE_CARD } from '../research-surface-classes'
import { ResearchChatCardFrame } from './research-chat-card-frame'
import { sendToThisChat } from './research-chat-card-send'
import type { ResearchChatCardProps } from './research-chat-card-types'

/** What the agent is asked when the person hands a mismatch to it. */
export function claimAskPrompt(claim: ResearchClaimAudit): string {
  const where = claim.location?.line ? ` (${claim.location.file}, line ${claim.location.line})` : ''
  return [
    `A claim in the paper${where} no longer agrees with its Run: ${claimProblemText(claim, false) ?? claim.text}`,
    `Claim: ${claim.text}`,
    `Evidence: ${claim.evidence.map(claimEvidenceText).join('; ') || 'none recorded'}.`,
    'Make the sentence agree with the current Run value, adjusting any wording that depends on the number.'
  ].join('\n')
}

function ClaimBusyActions({
  busy,
  error,
  children
}: {
  busy: boolean
  error: string | null
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-end gap-1" aria-busy={busy}>
        {children}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/** A number in the paper that its Run no longer gives: write the Run's value in, or ask the agent. */
export function ResearchChatClaimCard({
  card,
  chat,
  decided
}: ResearchChatCardProps<'claim'>): React.JSX.Element {
  const { claim } = card.data
  const update = claimTextUpdate(claim)
  const problem = claimProblemText(claim)
  const [busy, setBusy] = useState<'update' | 'ask' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run(kind: 'update' | 'ask'): Promise<void> {
    setBusy(kind)
    setError(null)
    const failure =
      kind === 'update'
        ? await updateClaimText(chat, claim)
        : await sendToThisChat(chat, claimAskPrompt(claim))
    setBusy(null)
    if (failure) {
      setError(failure)
      return
    }
    decided(
      kind === 'update' && update
        ? translate('research.chatCards.claim.updated', 'Wrote {{value}} into the paper', {
            value: update.label
          })
        : translate('research.chatCards.claim.asked', 'Asked the agent to fix a claim: {{claim}}', {
            claim: claim.text.slice(0, 80)
          })
    )
  }

  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.claim.label', 'Claim mismatch')}
      at={card.at}
      evidence={<EvidenceChip phase="Claim" stage={claim.stage} />}
    >
      <div className={cn(NOTICE_CARD, 'space-y-2 p-3')}>
        <p className="line-clamp-3 text-[13px] leading-snug">{claim.text}</p>
        {claim.evidence.map((evidence) => (
          <p
            key={`${evidence.run}:${evidence.metric}:${evidence.split ?? ''}:${evidence.role}`}
            className="truncate text-xs text-muted-foreground"
          >
            {claimEvidenceText(evidence)}
          </p>
        ))}
        {problem ? <p className="text-xs">{problem}</p> : null}
        <ClaimBusyActions busy={busy !== null} error={error}>
          <Button
            size="xs"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => void run('ask')}
          >
            <MessageSquareText aria-hidden />
            {busy === 'ask'
              ? translate('research.chatCards.claim.asking', 'Sending…')
              : translate('research.chatCards.claim.ask', 'Ask the agent')}
          </Button>
          {update ? (
            <Button size="xs" disabled={busy !== null} onClick={() => void run('update')}>
              <PencilLine aria-hidden />
              {busy === 'update'
                ? translate('research.chatCards.claim.updating', 'Updating…')
                : translate('research.chatCards.claim.update', 'Update text to {{value}}', {
                    value: update.label
                  })}
            </Button>
          ) : null}
        </ClaimBusyActions>
      </div>
    </ResearchChatCardFrame>
  )
}

const UNBACKED_SHOWN = 5

/** Result numbers in the paper that no claim backs: ask the agent to back them, or leave them. */
export function ResearchChatUnbackedCard({
  card,
  chat,
  decided
}: ResearchChatCardProps<'unbacked'>): React.JSX.Element {
  const { numbers } = card.data
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const count = numbers.length

  async function ask(): Promise<void> {
    setBusy(true)
    setError(null)
    const prompt = [
      'These result numbers in the paper have no claim backing them:',
      ...numbers
        .slice(0, 20)
        .map(
          (item) =>
            `- ${item.file}:${item.line}  ${texNumberText(item.text)}  ${texNumberText(item.context)}`
        ),
      'For each one that is a result, record a claim tied to the Run that produced it. Tell me which numbers are not results.'
    ].join('\n')
    const failure = await sendToThisChat(chat, prompt)
    setBusy(false)
    if (failure) {
      setError(failure)
      return
    }
    decided(
      translate(
        'research.chatCards.unbacked.asked',
        'Asked the agent to back {{count}} numbers in the paper',
        { count, defaultValue_one: 'Asked the agent to back {{count}} number in the paper' }
      )
    )
  }

  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.unbacked.label', 'Numbers without a claim')}
      at={card.at}
    >
      <div className={cn(NOTICE_CARD, 'space-y-2 p-3')}>
        <p className="text-[13px] leading-snug tabular-nums">
          {translate(
            'research.chatCards.unbacked.summary',
            '{{count}} result numbers in the paper are not tied to a Run',
            {
              count,
              defaultValue_one: '{{count}} result number in the paper is not tied to a Run'
            }
          )}
        </p>
        <ul className="space-y-0.5">
          {numbers.slice(0, UNBACKED_SHOWN).map((item) => (
            <li
              key={`${item.file}:${item.line}:${item.text}`}
              className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 text-xs"
            >
              <span className="font-mono tabular-nums">{texNumberText(item.text)}</span>
              <span className="truncate text-muted-foreground">{texNumberText(item.context)}</span>
            </li>
          ))}
        </ul>
        {count > UNBACKED_SHOWN ? (
          <p className="text-xs tabular-nums text-muted-foreground">
            {translate('research.chatCards.unbacked.more', 'and {{count}} more', {
              count: count - UNBACKED_SHOWN
            })}
          </p>
        ) : null}
        <ClaimBusyActions busy={busy} error={error}>
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              decided(
                translate(
                  'research.chatCards.unbacked.left',
                  'Left {{count}} numbers in the paper without a claim',
                  { count, defaultValue_one: 'Left {{count}} number in the paper without a claim' }
                )
              )
            }
          >
            {translate('research.chatCards.unbacked.leave', 'Not now')}
          </Button>
          <Button size="xs" disabled={busy} onClick={() => void ask()}>
            {busy
              ? translate('research.chatCards.claim.asking', 'Sending…')
              : translate('research.chatCards.unbacked.ask', 'Ask the agent to back them')}
          </Button>
        </ClaimBusyActions>
      </div>
    </ResearchChatCardFrame>
  )
}
