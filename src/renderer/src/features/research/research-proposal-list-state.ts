import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { installWindowVisibilityInterval } from '@/lib/window-visibility-interval'
import type { ResearchProposal } from '../../../../shared/research/research-proposals'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import type { ResearchFinding } from '../../../../shared/research/research-quality-findings'
import { openResearchChatTab } from './research-agent-review-launch'
import { handProposalToWorkbench } from './research-handoff-send'
import {
  deliverProposalDecision,
  sendApprovedProposalToExperimentChat,
  type ProposalDelivery
} from './research-proposal-delivery'
import { researchErrorText } from './research-error-text'
import { researchRecords } from './research-host-record-routes'
import { researchRecordsPollMs, researchRecordsSlug } from './research-host-records'

const POLL_MS = 10_000
const NO_PROPOSALS: ResearchProposal[] = []

export type ResearchProposalsState = {
  proposals: ResearchProposal[]
  error: string | null
  /** Shows a decision right away instead of waiting for the next read. */
  replace: (proposal: ResearchProposal) => void
}

/**
 * proposals.jsonl of one catalog Experiment, here or on its server, re-read every 10 s (30 s on a
 * server) while the window is visible.
 */
export function useResearchProposals(
  experiment: ExperimentRecord | undefined
): ResearchProposalsState {
  const slug = researchRecordsSlug(experiment)
  const workspacePath = experiment?.workspacePath ?? null
  const hostId = experiment?.hostId ?? null
  const workspaceId = experiment?.workspaceId ?? null
  const owner = JSON.stringify([hostId, workspaceId, workspacePath, slug])
  const [snapshot, setSnapshot] = useState<{
    owner: string
    proposals: ResearchProposal[]
    error: string | null
  } | null>(null)

  useEffect(() => {
    if (!slug || !workspacePath || !hostId || !workspaceId) {
      return
    }
    const host = { hostId, workspaceId }
    let active = true
    let reading = false
    const read = async (): Promise<void> => {
      if (reading) {
        return
      }
      reading = true
      try {
        const { proposals } = await researchRecords.proposals.list(host, {
          workspacePath,
          experiment: slug,
          state: 'all'
        })
        if (active) {
          setSnapshot({ owner, proposals, error: null })
        }
      } catch (cause) {
        if (active) {
          setSnapshot((previous) => ({
            owner,
            proposals: previous?.owner === owner ? previous.proposals : [],
            error: researchErrorText(cause)
          }))
        }
      } finally {
        reading = false
      }
    }
    const stop = installWindowVisibilityInterval({
      run: () => void read(),
      intervalMs: researchRecordsPollMs(hostId, POLL_MS)
    })
    return () => {
      active = false
      stop()
    }
  }, [owner, hostId, slug, workspaceId, workspacePath])

  const replace = useCallback(
    (proposal: ResearchProposal) =>
      setSnapshot((previous) =>
        previous?.owner === owner
          ? {
              ...previous,
              proposals: previous.proposals.map((entry) =>
                entry.id === proposal.id ? proposal : entry
              )
            }
          : previous
      ),
    [owner]
  )

  const current = snapshot?.owner === owner ? snapshot : null
  return useMemo(
    () => ({
      proposals: current?.proposals ?? NO_PROPOSALS,
      error: current?.error ?? null,
      replace
    }),
    [current, replace]
  )
}

/** Where an approved Run goes when the agent that proposed it is gone: a chat card's own chat. */
export type ProposalLaunchTarget = {
  /** The toast action, e.g. "Send to this chat". */
  label: string
  send: (proposal: ResearchProposal) => Promise<void>
}

export type ResearchProposalDecisions = {
  busyId: string | null
  errors: Readonly<Record<string, string>>
  decide: (proposal: ResearchProposal, decision: 'approved' | 'rejected', note: string) => void
  /** Tells the proposing agent about an approval again. */
  resend: (proposal: ResearchProposal) => void
  /** Hands an approved config-only proposal to the Experiment's docked chat to launch. */
  sendToExperimentChat: (proposal: ResearchProposal) => void
  /** "Implement" for an approved `needsCode` proposal: a coding chat takes it. */
  handToWorkbench: (proposal: ResearchProposal, findings: readonly ResearchFinding[]) => void
}

function deliveryToast(
  proposal: ResearchProposal,
  delivery: ProposalDelivery,
  sendToChat: () => void,
  sendLabel: string
): void {
  // Why the title: the person never sees proposal ids, and these toasts outlive the card.
  const title = proposal.title
  if (delivery.state === 'sent') {
    toast.success(
      translate('research.proposals.toldAgent', 'Told “{{agent}}” about “{{title}}”.', {
        agent: delivery.to,
        title
      })
    )
  } else if (delivery.state === 'failed') {
    toast.error(
      translate(
        'research.proposals.notTold',
        '“{{title}}”: the agent that proposed it was not told. {{reason}}',
        { title, reason: delivery.message }
      )
    )
  } else if (proposal.state === 'rejected') {
    toast.message(
      translate(
        'research.proposals.rejectedNoSession',
        'Rejected “{{title}}”. The agent that proposed it is no longer open.',
        { title }
      )
    )
  } else if (delivery.state === 'no-session' && !proposal.needsCode) {
    // Why: nobody launches an approved config-only Run unless an agent hears about it.
    toast.message(
      translate(
        'research.proposals.approvedNoSession',
        'Approved “{{title}}”. The agent that proposed it is no longer open.',
        { title }
      ),
      { action: { label: sendLabel, onClick: sendToChat } }
    )
  }
}

/** Approve and Reject as the user, tell the proposing agent, and hand approved Runs on. */
export function useResearchProposalDecisions(
  experiment: ExperimentRecord | undefined,
  replace: (proposal: ResearchProposal) => void,
  launchTarget?: ProposalLaunchTarget
): ResearchProposalDecisions {
  const [busyId, setBusyId] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const slug = researchRecordsSlug(experiment)

  /** One action at a time; a failure shows on the proposal's Needs-you row, or as a toast. */
  async function run(
    proposal: ResearchProposal,
    work: () => Promise<void>,
    report: 'row' | 'toast' = 'row'
  ): Promise<void> {
    if (busyId) {
      return
    }
    setBusyId(proposal.id)
    setErrors(({ [proposal.id]: _cleared, ...rest }) => rest)
    try {
      await work()
    } catch (cause) {
      if (report === 'toast') {
        toast.error(researchErrorText(cause))
      } else {
        setErrors((current) => ({ ...current, [proposal.id]: researchErrorText(cause) }))
      }
    } finally {
      setBusyId(null)
    }
  }

  async function sendToChat(owner: ExperimentRecord, proposal: ResearchProposal): Promise<void> {
    if (launchTarget) {
      await launchTarget.send(proposal)
      return
    }
    const outcome = await sendApprovedProposalToExperimentChat(owner, proposal)
    if (!outcome.ok) {
      throw new Error(outcome.message)
    }
  }
  const sendLabel =
    launchTarget?.label ??
    translate('research.proposals.sendToExperimentChat', 'Send to experiment chat')

  return {
    busyId,
    errors,
    decide: (proposal, decision, note) => {
      if (!experiment || !slug) {
        return
      }
      void run(proposal, async () => {
        const { proposal: decided } = await researchRecords.proposals.decide(experiment, {
          workspacePath: experiment.workspacePath,
          experiment: slug,
          id: proposal.id,
          decision,
          note: note.trim() || null
        })
        replace(decided)
        deliveryToast(
          decided,
          await deliverProposalDecision(experiment, decided),
          () => {
            void run(decided, () => sendToChat(experiment, decided), 'toast')
          },
          sendLabel
        )
      })
    },
    resend: (proposal) => {
      if (experiment) {
        void run(
          proposal,
          async () =>
            deliveryToast(
              proposal,
              await deliverProposalDecision(experiment, proposal),
              () => {
                void run(proposal, () => sendToChat(experiment, proposal), 'toast')
              },
              sendLabel
            ),
          'toast'
        )
      }
    },
    sendToExperimentChat: (proposal) => {
      if (experiment) {
        void run(proposal, () => sendToChat(experiment, proposal), 'toast')
      }
    },
    handToWorkbench: (proposal, findings) => {
      if (!experiment) {
        return
      }
      void run(proposal, async () => {
        const handoff = await handProposalToWorkbench(experiment, proposal, findings)
        if (!handoff.ok) {
          throw new Error(handoff.message)
        }
        replace(handoff.proposal)
        toast.success(
          translate('research.proposals.handedTo', 'Handed “{{title}}” to {{agent}}.', {
            title: proposal.title,
            agent: handoff.label
          }),
          {
            action: {
              label: translate('research.proposals.open', 'Open'),
              onClick: () => openResearchChatTab(experiment.workspaceId, handoff.sessionId)
            }
          }
        )
      })
    }
  }
}
