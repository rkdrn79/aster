import { createBrowserUuid } from '@/lib/browser-uuid'
import type { TuiAgent } from '../../../../shared/tui-agent'
import type { ExecutionHostId } from '../../../../shared/execution-host'
import {
  researchLoopPrompt,
  type ResearchLoopContract
} from '../../../../shared/research/worker-prompts/loop-prompt'
import { useResearchRecords } from './research-records-store'
import { launchResearchBackgroundAgent } from './research-background-agent-launch'
import { createCatalogExperiment } from './research-experiment-catalog-import'
import type { selectResearchWorkspaceContext } from './research-workspace-context'
import { researchHarnessBridge } from './use-research-harness-experiment'
import { researchChatTitle } from './research-chat-label'
import { withResearchSkill } from './research-skill-invocation'
import { RESEARCH_SKILLS } from './research-skill-pointers'

export { researchLoopPrompt }
export type { ResearchLoopContract }

type LoopCoordinator = {
  workspaceId: string
  hostId: ExecutionHostId
  workspaceLabel: string
  experimentId: string | null
  agent: TuiAgent
  surface: 'chat' | 'terminal'
  objective: string
  prompt: string
}

/** Opens the coordinator chat in the current workspace and lists it under Background agent tasks. */
async function launchResearchLoopCoordinator({
  workspaceId,
  hostId,
  workspaceLabel,
  experimentId,
  agent,
  surface,
  objective,
  prompt
}: LoopCoordinator): Promise<void> {
  const started = await launchResearchBackgroundAgent(
    {
      agent,
      hostId,
      workspaceId,
      surface,
      prompt,
      promptDelivery: surface === 'chat' ? 'auto-submit' : 'submit-after-ready',
      label: researchChatTitle('Research loop', objective),
      category: 'orchestrate'
    },
    {
      id: createBrowserUuid(),
      sourceWorkspaceId: workspaceId,
      sourceHostId: hostId,
      sourceExperimentId: experimentId,
      targetWorkspaceId: workspaceId,
      targetHostId: hostId,
      targetLabel: workspaceLabel,
      agent,
      task: `Research loop: ${objective}`.slice(0, 240)
    }
  )
  if (!started.ok) {
    throw new Error(
      started.stage === 'record'
        ? `The loop started, but its Background task was not saved. ${started.error}`
        : 'The agent could not be started. Check it in Settings.'
    )
  }
}

/**
 * Creates the Experiment when it is new, records the contract as the loop's objective note, and
 * starts a coordinator agent that follows the loop skill.
 */
export async function startResearchLoop({
  context,
  newExperimentName,
  contract,
  agent,
  surface
}: {
  context: ReturnType<typeof selectResearchWorkspaceContext>
  /** Set to create a new Experiment; otherwise `contract.experiment` names an existing slug. */
  newExperimentName: string | null
  contract: ResearchLoopContract
  agent: TuiAgent
  surface: 'chat' | 'terminal'
}): Promise<void> {
  const { workspaceId, workspacePath, hostId } = context
  const harness = researchHarnessBridge()
  if (
    !workspaceId ||
    !workspacePath ||
    hostId !== 'local' ||
    !harness.location ||
    !harness.loopStart
  ) {
    throw new Error('Research loops run in local projects for now.')
  }
  const location = await harness.location()
  const experiment = newExperimentName
    ? await createCatalogExperiment(context, newExperimentName)
    : contract.experiment
  const note = await harness.loopStart({ workspacePath, ...contract, experiment })
  const experimentId =
    useResearchRecords
      .getState()
      .document?.experiments.find(
        (entry) =>
          entry.workspaceId === workspaceId &&
          entry.hostId === hostId &&
          entry.catalogSlug === note.experiment
      )?.id ?? null
  await launchResearchLoopCoordinator({
    workspaceId,
    hostId,
    workspaceLabel: context.workspaceName ?? context.projectName ?? 'This workspace',
    experimentId,
    agent,
    surface,
    objective: contract.objective,
    prompt: withResearchSkill(
      researchLoopPrompt(location, { ...contract, experiment: note.experiment }, note.entryId),
      { hostId, agent, skill: RESEARCH_SKILLS.loop }
    )
  })
}
