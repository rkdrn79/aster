import { useState } from 'react'
import { Check, FileWarning, MessageSquare, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { translate } from '@/i18n/i18n'
import { useDeadlineClock } from '@/features/research/use-deadline-clock'
import { hostUpdateNeededText } from '@/web/web-research-decisions'
import type { ResearchProposal } from '../../../shared/research/research-proposals'
import { phoneProposalDecisionMessage } from './phone-proposal-actions'
import { formatPhoneTimeAgo } from './phone-time-ago'
import { usePhoneNavigation } from './phone-navigation-store'
import {
  PhoneEmptyState,
  PhoneScrollBody,
  PhoneSection,
  PhoneSectionNote,
  PhoneStatusPill,
  type PhoneStatusTone
} from './PhoneListLayout'
import { usePhoneProposal } from './use-phone-proposal'

function statePill(state: ResearchProposal['state']): { label: string; tone: PhoneStatusTone } {
  switch (state) {
    case 'pending':
      return {
        label: translate('web.phone.proposal.pending', 'Waiting for you'),
        tone: 'attention'
      }
    case 'approved':
      return { label: translate('web.phone.proposal.approved', 'Approved'), tone: 'success' }
    case 'rejected':
      return { label: translate('web.phone.proposal.rejected', 'Rejected'), tone: 'neutral' }
    case 'launched':
      return { label: translate('web.phone.proposal.launched', 'Launched'), tone: 'working' }
  }
}

function agentLabel(proposal: ResearchProposal): string {
  const provider = proposal.agent?.provider
  return provider === 'claude-code'
    ? 'Claude'
    : provider === 'codex'
      ? 'Codex'
      : (provider ?? translate('web.phone.proposal.anAgent', 'an agent'))
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="px-4 py-3">
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <div className="mt-0.5 text-base leading-snug break-words whitespace-pre-line">
        {children}
      </div>
    </div>
  )
}

/** The person's decision: a note for the agent, then Reject or Approve; or a question instead. */
function DecisionForm({
  state
}: {
  state: ReturnType<typeof usePhoneProposal>
}): React.JSX.Element {
  const [note, setNote] = useState('')
  const busy = state.busy !== null
  return (
    <div
      className="shrink-0 space-y-2 border-t border-border bg-background px-4 pt-3 pb-3"
      aria-label={translate('web.phone.proposal.yourDecision', 'Your decision')}
      role="group"
    >
      <Textarea
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder={translate('web.phoneInbox.proposal.note', 'Note for the agent (optional)')}
        aria-label={translate('web.phoneInbox.proposal.noteLabel', 'Note for the agent')}
        rows={1}
        className="min-h-11"
      />
      <div className="grid grid-cols-2 gap-3">
        <Button
          variant="outline"
          className="h-11"
          disabled={busy}
          onClick={() => void state.decide('rejected', note)}
        >
          <X aria-hidden />
          {state.busy === 'rejected'
            ? translate('web.phone.proposal.rejecting', 'Rejecting…')
            : translate('web.phone.proposal.reject', 'Reject')}
        </Button>
        <Button
          className="h-11"
          disabled={busy}
          onClick={() => void state.decide('approved', note)}
        >
          <Check aria-hidden />
          {state.busy === 'approved'
            ? translate('web.phone.plan.approving', 'Approving…')
            : translate('web.phone.proposal.approve', 'Approve')}
        </Button>
      </div>
      <Button
        variant="ghost"
        className="h-9 w-full"
        disabled={busy || !note.trim()}
        onClick={() => void state.comment(note).then((ok) => ok && setNote(''))}
      >
        <MessageSquare aria-hidden />
        {state.busy === 'comment'
          ? translate('web.phone.proposal.sending', 'Sending…')
          : translate('web.phone.proposal.askInstead', 'Send the note as a question instead')}
      </Button>
    </div>
  )
}

/** One agent proposal: why, what it runs, and the person's decision, recorded on the host. */
export function PhoneProposalScreen({
  worktreeId,
  experiment,
  proposalId
}: {
  worktreeId: string
  experiment: string
  proposalId: string
}): React.JSX.Element {
  const state = usePhoneProposal({ worktreeId, experiment, proposal: proposalId })
  const now = useDeadlineClock(30_000)
  const push = usePhoneNavigation((store) => store.push)
  const { proposal } = state
  if (state.status === 'update-needed') {
    return (
      <PhoneEmptyState
        icon={FileWarning}
        title={translate('web.phone.updateNeeded', 'Server update needed')}
      >
        {hostUpdateNeededText()}
      </PhoneEmptyState>
    )
  }
  if (!proposal) {
    return (
      <PhoneEmptyState
        icon={FileWarning}
        title={
          state.status === 'loading'
            ? translate('web.phone.proposal.reading', 'Reading the proposal…')
            : translate('web.phone.proposal.notFound', 'Proposal not found')
        }
      >
        {state.error}
      </PhoneEmptyState>
    )
  }
  const pill = statePill(proposal.state)
  const handOff =
    proposal.state === 'approved' &&
    state.delivery !== null &&
    state.delivery.state !== 'sent' &&
    !proposal.handoff
  const configChanges = Object.entries(proposal.configChanges ?? {})
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PhoneScrollBody>
        <div className="px-8 pt-5">
          <div className="flex items-center gap-2">
            <PhoneStatusPill tone={pill.tone}>{pill.label}</PhoneStatusPill>
            {proposal.needsCode ? (
              <PhoneStatusPill tone="neutral">
                {translate('web.phone.proposal.needsCode', 'Needs code')}
              </PhoneStatusPill>
            ) : null}
          </div>
          <p className="mt-2 text-[13px] text-muted-foreground">
            {translate('web.phone.proposal.from', '{{id}} · from {{agent}} · {{time}}', {
              id: proposal.id,
              agent: agentLabel(proposal),
              time: formatPhoneTimeAgo(Date.parse(proposal.at), now)
            })}
          </p>
        </div>
        <PhoneSection label={translate('web.phoneInbox.proposal.why', 'Why')}>
          <Field label={translate('web.phone.proposal.rationale', 'Rationale')}>
            {proposal.rationale}
          </Field>
          {proposal.findings.length || proposal.runs.length ? (
            <Field label={translate('web.phoneInbox.proposal.basedOn', 'Based on')}>
              {[...proposal.findings, ...proposal.runs].join(', ')}
            </Field>
          ) : null}
        </PhoneSection>
        <PhoneSection label={translate('web.phoneInbox.proposal.runs', 'What it runs')}>
          <pre className="bg-editor-surface px-4 py-3 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
            {proposal.command}
          </pre>
          {proposal.cwd && proposal.cwd !== '.' ? (
            <Field label={translate('web.phone.proposal.cwd', 'Working directory')}>
              {proposal.cwd}
            </Field>
          ) : null}
          {configChanges.length ? (
            <Field label={translate('web.phone.proposal.config', 'Config changes')}>
              {configChanges.map(([key, value]) => `${key} = ${JSON.stringify(value)}`).join('\n')}
            </Field>
          ) : null}
        </PhoneSection>
        {proposal.decision ? (
          <PhoneSection label={translate('web.phone.proposal.decision', 'Decision')}>
            <Field
              label={
                proposal.decision.decision === 'approved'
                  ? translate('web.phone.proposal.approvedByYou', 'Approved by you')
                  : translate('web.phone.proposal.rejectedByYou', 'Rejected by you')
              }
            >
              {proposal.decision.note || translate('web.phone.proposal.noNote', 'No note')}
            </Field>
            {proposal.launchedRun ? (
              <Field label={translate('web.phone.proposal.launchedAs', 'Launched as')}>
                {proposal.launchedRun}
              </Field>
            ) : null}
          </PhoneSection>
        ) : null}
        {state.outcome ? <PhoneSectionNote>{state.outcome}</PhoneSectionNote> : null}
        {state.error ? (
          <p role="alert" className="px-8 pt-3 text-[13px] text-destructive">
            {state.error}
          </p>
        ) : null}
        {handOff ? (
          <div className="px-4 pt-3">
            <Button
              variant="outline"
              className="h-11 w-full"
              onClick={() =>
                push({
                  kind: 'new-agent',
                  worktreeId,
                  title: translate('web.phoneInbox.newAgentTitle', 'New agent'),
                  prompt: phoneProposalDecisionMessage(proposal)
                })
              }
            >
              {translate('web.phone.proposal.handOff', 'Hand it to an agent')}
            </Button>
          </div>
        ) : null}
      </PhoneScrollBody>
      {proposal.state === 'pending' ? <DecisionForm state={state} /> : null}
    </div>
  )
}
