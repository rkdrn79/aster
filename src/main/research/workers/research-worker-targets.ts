import { updateExperimentBrief } from '../../../research-harness/research-experiment-brief.mjs'
import { appendLoopNote } from '../../../research-harness/research-loop-ledger.mjs'
import { researchLoopPrompt } from '../../../shared/research/worker-prompts/loop-prompt'
import { RESEARCH_SKILLS } from '../../../shared/research/worker-prompts/skill-pointers'
import { buildWorkbenchTaskPacket } from '../../../shared/research/worker-prompts/workbench-task-packet'
import { proposalAsListed, requireUnchangedRecord } from '../attention/research-decision-binding'
import {
  listResearchHostFindings,
  showResearchHostBrief
} from '../research-host-records-experiment'
import {
  checkedResearchExperiment,
  handoffResearchProjectProposal
} from '../research-project-decisions'
import type { ResearchProjectRoot } from '../research-project-files'
import {
  authorOf,
  catalogNames,
  harnessLocationOf,
  refuse,
  requireCli,
  type WorkerSpec,
  type WorkerTarget,
  type WorkerTargetDeps
} from './research-worker-spec'
import { rebuttalReviewerSpecs, sampleJudgeSpec } from './research-worker-targets-review'

// What each kind of person-started worker is, built from the project's records on the host that
// runs it (docs/ASTER-MAC-OFF.md D2): its prompt (the shared builders the desktop's launches use),
// its model category and skill, and what to record once its chat exists. The desktop's own
// launches build the same prompts from its renderer state; these read the project's files.
// Implement and the loop are here; the judge and the simulated reviewers are in
// research-worker-targets-review.ts.

// ---------------------------------------------------------------------------------------------

async function implementSpec(
  root: ResearchProjectRoot,
  target: Extract<WorkerTarget, { kind: 'implement' }>,
  expectedHash: string | undefined,
  deps: WorkerTargetDeps
): Promise<WorkerSpec> {
  const proposal = await proposalAsListed(root, target.experiment, target.proposal)
  if (!proposal) {
    refuse(`There is no proposal ${target.proposal} in ${target.experiment}.`)
  }
  requireUnchangedRecord(expectedHash, proposal, `Proposal ${proposal.id}`)
  if (proposal.state !== 'approved') {
    refuse(
      `Proposal ${proposal.id} is ${proposal.state}; only an approved proposal is implemented.`
    )
  }
  if (!proposal.needsCode) {
    refuse(`Proposal ${proposal.id} needs no code change; launch its Run as it is.`)
  }
  const cli = requireCli(deps)
  const names = await catalogNames(root)
  const findings = await listResearchHostFindings(root, {
    experiment: proposal.experiment,
    status: 'all'
  }).catch(() => ({ findings: [] }))
  const packet = buildWorkbenchTaskPacket({
    proposal,
    experimentName: names.experiments.get(proposal.experiment) ?? proposal.experiment,
    harness: { cli, projectPath: root.path },
    findings: findings.findings.filter((finding) => proposal.findings.includes(finding.id)),
    runName: (reference) => names.runs.get(reference) ?? reference
  })
  return {
    kind: 'implement',
    label: `Implement · ${proposal.id}`,
    category: 'experiment-design',
    skill: RESEARCH_SKILLS.core,
    provider: authorOf(deps),
    prompt: () => packet,
    subject: `implement:${proposal.experiment}/${proposal.id}`,
    after: async (sessionId) => {
      await handoffResearchProjectProposal(root, {
        experiment: proposal.experiment,
        id: proposal.id,
        sessionId
      })
    }
  }
}

async function loopSpec(
  root: ResearchProjectRoot,
  target: Extract<WorkerTarget, { kind: 'loop' }>,
  deps: WorkerTargetDeps
): Promise<WorkerSpec> {
  // Why the desktop's own limit: more parallel runs than this are the person's call at the form.
  if (target.maxParallel > 4) {
    refuse('A loop runs at most 4 runs at a time.')
  }
  const cli = requireCli(deps)
  await checkedResearchExperiment(root, target.experiment)
  const { brief } = await showResearchHostBrief(root, { experiment: target.experiment })
  if (
    brief?.primaryMetric &&
    (brief.primaryMetric.name !== target.metric ||
      brief.primaryMetric.direction !== target.direction)
  ) {
    refuse('The selected metric conflicts with this Experiment brief. Update the brief first.')
  }
  await updateExperimentBrief(
    root.path,
    target.experiment,
    {
      ...(!brief?.question ? { question: target.objective } : {}),
      ...(!brief?.primaryMetric
        ? { primaryMetric: { name: target.metric, direction: target.direction, split: null } }
        : {}),
      agentPolicy: { proposals: 'budgeted' }
    },
    { by: 'user' }
  )
  const note = await appendLoopNote(root.path, {
    experiment: target.experiment,
    kind: 'objective',
    text: target.objective,
    data: {
      metric: target.metric,
      direction: target.direction,
      maxRuns: target.maxRuns,
      maxHours: target.maxHours,
      maxParallel: target.maxParallel,
      gpuPolicy: target.gpuPolicy,
      stopWhen: 'budget used, objective met, or 3 runs in a row without improvement',
      setBy: 'user'
    }
  })
  const contract = {
    experiment: note.experiment,
    objective: target.objective,
    metric: target.metric,
    direction: target.direction,
    maxRuns: target.maxRuns,
    maxHours: target.maxHours,
    maxParallel: target.maxParallel,
    gpuPolicy: target.gpuPolicy
  }
  const location = harnessLocationOf(cli)
  return {
    kind: 'loop',
    label: `Loop · ${note.experiment}`,
    category: 'orchestrate',
    skill: RESEARCH_SKILLS.loop,
    provider: authorOf(deps),
    prompt: () => researchLoopPrompt(location, contract, note.entry.id),
    subject: `loop:${note.experiment}`
  }
}

/**
 * The workers a person's start asks for: one for most kinds, one per reviewer for the rebuttal's.
 * `expectedHash` binds `implement` to the proposal as the person saw it; the other kinds act on
 * what the person typed, so there is no record to bind.
 */
export async function buildWorkerSpecs(
  root: ResearchProjectRoot,
  target: WorkerTarget,
  expectedHash: string | undefined,
  deps: WorkerTargetDeps
): Promise<WorkerSpec[]> {
  switch (target.kind) {
    case 'implement':
      return [await implementSpec(root, target, expectedHash, deps)]
    case 'loop':
      return [await loopSpec(root, target, deps)]
    case 'sample-judge':
      return [await sampleJudgeSpec(root, target, deps)]
    case 'rebuttal-reviewers':
      return rebuttalReviewerSpecs(root, target, deps)
  }
}
