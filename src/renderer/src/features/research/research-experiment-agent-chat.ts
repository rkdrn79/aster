import { create } from 'zustand'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { launchResearchChat } from './ResearchAgentChatPane'
import {
  CATALOG_ONLY,
  loadAgentReviewSetup,
  researchChatTab,
  reviewChatAgent,
  sendToResearchChat,
  type AgentReviewOutcome,
  type AgentReviewScope
} from './research-agent-review-launch'
import {
  buildAgentReviewPrompt,
  type AgentReviewSetup,
  type AgentReviewTarget
} from './research-agent-review-prompt'
import { researchConversationHomeKey } from './research-conversation-home'
import { linkResearchConversation } from './research-conversation-link'
import { useResearchRecords } from './research-records-store'
import { catalogExperimentSlug } from './use-research-harness-experiment'
import { researchChatTitle } from './research-chat-label'
import {
  analysisAddCommand,
  experimentChatIntro,
  experimentDesignGuideLine,
  experimentRequest,
  proposalAddCommand
} from './research-experiment-agent-requests'
import { RESEARCH_SKILLS, type ResearchSkill } from './research-skill-pointers'

/** Whether each Experiment's docked chat is shown; open unless the user closed it. */
export const useExperimentChatPanel = create<{
  closedIds: Record<string, boolean>
  setOpen: (experimentId: string, open: boolean) => void
}>((set) => ({
  closedIds: {},
  setOpen: (experimentId, open) =>
    set((state) => ({ closedIds: { ...state.closedIds, [experimentId]: !open } }))
}))

/** Where an Experiment's agent works: its catalog slug in its project, on whichever host. */
export function experimentChatScope(experiment: ExperimentRecord): AgentReviewScope | null {
  const slug = catalogExperimentSlug(experiment)
  return slug
    ? {
        workspaceId: experiment.workspaceId,
        hostId: experiment.hostId,
        workspacePath: experiment.workspacePath,
        experiment: slug,
        name: experiment.name
      }
    : null
}

/** What the notebook and the docked chat ask the experiment agent for. */
export type ExperimentChatRequest =
  | 'design'
  | 'analyze'
  | 'explain-failure'
  | 'next-run'
  | 'full-review'
  | 'draft-conclusion'

export function experimentChatPrompt(
  request: ExperimentChatRequest,
  setup: AgentReviewSetup
): string {
  const slug = setup.experiment
  switch (request) {
    case 'design':
      return experimentRequest(
        setup,
        'Help me design the experiments.',
        'design',
        `${experimentDesignGuideLine(setup)} Then follow it: read what exists (context, the manuscript, \`plan list\`), ask me only what you cannot infer (compute first; never invent a budget), draft or update the plan, run the reviewer pre-mortem, \`plan check\`, revise at most twice, \`plan submit\`, and end your turn with the summary the guide asks for. When this is only about this Experiment's own question, write its brief with \`brief set --experiment ${slug} … --by agent\` and propose its first Runs with \`${proposalAddCommand(setup)}\` (--needs-code when the code must change) instead. Do not launch anything yet.`
      )
    case 'analyze':
      return experimentRequest(
        setup,
        'Analyze the results against the brief.',
        'analysis',
        `Analyze the results against the brief: compare each Run with the baseline on the primary metric, group Runs that differ only in their seed, and assess the evidence for any difference. Find <record-root> from the catalog path in context (.aster/ or legacy research/). Make the figure or table that addresses the question, save it under <record-root>/experiments/${slug}/analysis/, and record it with \`${analysisAddCommand(setup)}\`. Reply with the takeaway and limitations in one paragraph.`
      )
    case 'explain-failure':
      return experimentRequest(
        setup,
        'Explain the failed, stalled, or suspicious Runs.',
        'failures',
        'Explain the failed, stalled, or suspicious Runs: read their run.json, log tails, and metrics, and give the likely cause with file and line evidence. Record evidence-backed problems with `quality add`. If a code change would fix it, propose the rerun with `proposal add … --needs-code`; do not edit code here.'
      )
    case 'next-run':
      return experimentRequest(
        setup,
        'Suggest the most informative next Run.',
        'next run',
        `Suggest the single most informative next Run and why. Follow the brief's proposals policy: under approval, record it with \`${proposalAddCommand(setup)}\` (--needs-code when the code must change) and wait for my decision.`
      )
    case 'full-review':
      return buildAgentReviewPrompt(setup, { kind: 'experiment' })
    case 'draft-conclusion':
      return experimentRequest(
        setup,
        'Draft the conclusion of this Experiment.',
        'conclusion',
        "Draft the conclusion of this Experiment in three to five sentences: answer the brief's question, name the Runs, seed counts, and analyses it rests on, and say what it does not show. Reply with the draft only. Do not write it to the brief; I edit and save the conclusion myself."
      )
  }
}

/** The skill each request's job needs, called at the top of the message that asks for it. */
export function experimentChatSkill(request: ExperimentChatRequest): ResearchSkill {
  switch (request) {
    case 'design':
      return RESEARCH_SKILLS.experimentDesign
    case 'analyze':
    case 'draft-conclusion':
      return RESEARCH_SKILLS.analysis
    case 'explain-failure':
      return RESEARCH_SKILLS.runs
    case 'next-run':
      return RESEARCH_SKILLS.core
    case 'full-review':
      return RESEARCH_SKILLS.review
  }
}

/** Why a Run failed, for a failed Run that has no rule finding to triage. */
export function failedRunPrompt(setup: AgentReviewSetup, run: string): string {
  return experimentRequest(
    setup,
    `Diagnose why Run ${run} failed.`,
    `Run ${run}`,
    `Run ${run} failed. Read \`run show ${run} --log-lines 200\`, its run.json, config, and code.patch, and explain the likely cause with file and line evidence. Record evidence-backed problems with \`quality add\`. If a rerun would fix it, propose it with \`proposal add\` (--needs-code when the code must change).`
  )
}

/** The docked chat's one-click requests. */
export const EXPERIMENT_CHAT_QUICK_PROMPTS: readonly {
  label: string
  request: ExperimentChatRequest
}[] = [
  { label: 'Design', request: 'design' },
  { label: 'Analyze', request: 'analyze' },
  { label: 'Explain failure', request: 'explain-failure' },
  { label: 'Next run', request: 'next-run' },
  { label: 'Full review', request: 'full-review' }
]

function currentRecord(experiment: ExperimentRecord): ExperimentRecord {
  return (
    useResearchRecords
      .getState()
      .document?.experiments.find((entry) => entry.id === experiment.id) ?? experiment
  )
}

export async function bindExperimentAgentSession(
  experiment: ExperimentRecord,
  sessionId: string | null
): Promise<void> {
  await useResearchRecords.getState().update((current) => {
    const existing = current.experiments.find(
      (entry) =>
        entry.id === experiment.id &&
        entry.workspaceId === experiment.workspaceId &&
        entry.hostId === experiment.hostId
    )
    if (!existing) {
      throw new Error('This Experiment is no longer available.')
    }
    const conversationHomes = { ...current.conversationHomes }
    for (const id of [existing.experimentAgentSessionId, sessionId]) {
      if (id) {
        conversationHomes[
          researchConversationHomeKey(experiment.hostId, experiment.workspaceId, id)
        ] = { kind: 'experiment', experimentId: experiment.id }
      }
    }
    return {
      ...current,
      conversationHomes,
      experiments: current.experiments.map((entry) =>
        entry.id === experiment.id
          ? {
              ...entry,
              experimentAgentSessionId: sessionId || undefined,
              updatedAt: new Date().toISOString()
            }
          : entry
      )
    }
  })
  const tab = sessionId ? researchChatTab(experiment.workspaceId, sessionId) : undefined
  if (tab) {
    // Why: linking lists the chat under its Experiment in the sidebar, like other conversations.
    await linkResearchConversation(
      { tabId: tab.id, workspaceId: experiment.workspaceId, hostId: experiment.hostId },
      experiment.id
    ).catch(() => undefined)
  }
}

/**
 * Starts the Experiment's docked chat and binds it. A catalog Experiment's chat opens with the
 * intro so the agent knows its role and where it works, then the request when there is one.
 */
export async function launchExperimentAgent(
  experiment: ExperimentRecord,
  agent: TuiAgent,
  request?: string,
  skill: ResearchSkill = RESEARCH_SKILLS.core
): Promise<string | null> {
  const scope = experimentChatScope(experiment)
  const first = scope
    ? await loadAgentReviewSetup(scope).then(
        (setup) => experimentChatIntro(setup, experiment.name, request),
        () => request
      )
    : request
  const result = await launchResearchChat({
    hostId: experiment.hostId,
    workspaceId: experiment.workspaceId,
    agent,
    prompt: first,
    label: researchChatTitle(experiment.name, 'agent'),
    skill
  })
  if ('error' in result) {
    return result.error
  }
  try {
    await bindExperimentAgentSession(experiment, result.sessionId)
    return null
  } catch (cause) {
    return `Experiment chat started but was not linked. ${String(cause)}`
  }
}

/** Sends a message to the Experiment's docked chat, starting one when none is open. */
export async function sendToExperimentChat(
  experiment: ExperimentRecord,
  prompt: string,
  /** The request's job; the chat's own role (aster-core) when it is a plain message. */
  skill: ResearchSkill = RESEARCH_SKILLS.core
): Promise<AgentReviewOutcome> {
  useExperimentChatPanel.getState().setOpen(experiment.id, true)
  const record = currentRecord(experiment)
  const sent = record.experimentAgentSessionId
    ? await sendToResearchChat(record.workspaceId, record.experimentAgentSessionId, prompt, skill)
    : null
  if (sent) {
    return sent
  }
  const error = await launchExperimentAgent(record, reviewChatAgent(), prompt, skill)
  return error ? { ok: false, message: error } : { ok: true }
}

/** Builds a request from the Experiment's harness setup and sends it to its docked chat. */
export async function askExperimentChat(
  experiment: ExperimentRecord,
  build: (setup: AgentReviewSetup) => string,
  skill?: ResearchSkill
): Promise<AgentReviewOutcome> {
  const scope = experimentChatScope(experiment)
  if (!scope) {
    return { ok: false, message: CATALOG_ONLY }
  }
  return sendToExperimentChat(experiment, build(await loadAgentReviewSetup(scope)), skill)
}

/** A triage or review for the Experiment's chat: builds its prompt and sends it there. */
export function askExperimentAgent(
  experiment: ExperimentRecord,
  target: AgentReviewTarget
): Promise<AgentReviewOutcome> {
  return askExperimentChat(
    experiment,
    (setup) => buildAgentReviewPrompt(setup, target),
    RESEARCH_SKILLS.review
  )
}
