import { useMemo, useState } from 'react'
import { Bot, Check, X } from 'lucide-react'
import { diffWordsWithSpace } from 'diff'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import {
  proposalOutcome,
  type RebuttalReplyProposal
} from '../../../../research-harness/research-rebuttal-records.mjs'
import { historyTimeText } from './research-rebuttal-view'
import { RebuttalTranslationBlock } from './ResearchRebuttalTranslation'
import { NOTICE_CARD, REVEAL } from './research-surface-classes'

/** A word-level diff, removed words struck through and added words underlined. */
export function RebuttalDiff({
  before,
  after
}: {
  before: string
  after: string
}): React.JSX.Element {
  const parts = useMemo(() => diffWordsWithSpace(before, after), [before, after])
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-6">
      {parts.map((part, index) => (
        <span
          key={index}
          className={cn(
            part.added &&
              'rounded-xs bg-status-success-background text-foreground underline decoration-status-success/70 decoration-1 underline-offset-2',
            part.removed && 'text-muted-foreground line-through decoration-destructive/70'
          )}
        >
          {part.value}
        </span>
      ))}
    </p>
  )
}

type Props = {
  proposal: RebuttalReplyProposal
  current: string
  readOnly: boolean
  /** Each resolves to an error message, or null once done. */
  onAccept: () => Promise<string | null>
  onDiscard: () => Promise<string | null>
}

/** Agent text waiting for the person: Ask first is on, or it arrived while they typed. */
export function ResearchRebuttalProposalCard({
  proposal,
  current,
  readOnly,
  onAccept,
  onDiscard
}: Props): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const outcome = proposalOutcome(current, proposal)

  async function run(task: () => Promise<string | null>): Promise<void> {
    setBusy(true)
    setError(await task())
    setBusy(false)
  }

  return (
    <section
      aria-label={translate(
        'research.rebuttal.proposalCard.ariaLabel',
        'Suggested change from the agent'
      )}
      className={cn(NOTICE_CARD, REVEAL, 'space-y-2 p-3')}
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <Bot className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="font-medium">
          {translate('research.rebuttal.proposalCard.title', 'Suggested change')}
        </span>
        <span className="text-muted-foreground">
          {proposal.heldWhileTyping
            ? translate(
                'research.rebuttal.proposalCard.heldWhileTyping',
                'written while you were typing'
              )
            : proposal.kind === 'passage'
              ? translate('research.rebuttal.proposalCard.passage', 'to a passage')
              : translate('research.rebuttal.proposalCard.wholeReply', 'to the whole reply')}
          {proposal.request ? ` · ${proposal.request}` : ''}
        </span>
        <span className="ml-auto text-2xs text-muted-foreground">
          {historyTimeText(proposal.at)}
        </span>
      </header>
      {proposal.kind === 'passage' && proposal.find !== null && proposal.replace !== null ? (
        <RebuttalDiff before={proposal.find} after={proposal.replace} />
      ) : (
        <RebuttalDiff
          before={outcome.mode === 'conflict' ? proposal.base : current}
          after={proposal.text}
        />
      )}
      <RebuttalTranslationBlock exact tkey={`reply:${proposal.slot}`} source={proposal.text} />
      {outcome.mode === 'overwrites' ? (
        <p className="text-xs text-status-warning">
          {translate(
            'research.rebuttal.proposalCard.overwrites',
            'You changed this reply after the agent read it. Accepting replaces those edits; they stay in Versions.'
          )}
        </p>
      ) : outcome.mode === 'conflict' ? (
        <p role="alert" className="text-xs text-status-warning">
          {translate(
            'research.rebuttal.proposalCard.conflict',
            'The passage changed since the agent wrote this, so it cannot be applied. Copy what you want, then discard it.'
          )}
        </p>
      ) : null}
      {readOnly ? null : (
        <div className="flex items-center justify-end gap-2">
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => void run(onDiscard)}>
            <X aria-hidden /> {translate('research.rebuttal.proposalCard.discard', 'Discard')}
          </Button>
          <Button
            size="xs"
            disabled={busy || outcome.mode === 'conflict'}
            onClick={() => void run(onAccept)}
          >
            <Check aria-hidden /> {translate('research.rebuttal.proposalCard.accept', 'Accept')}
          </Button>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  )
}
