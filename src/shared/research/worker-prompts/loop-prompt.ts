import { withAsterContext } from '../../aster-context-block'
import { CLI_NAME } from '../../product-brand'
import type { ResearchHarnessLocation } from '../research-harness-results'
import { RESEARCH_SKILLS } from './skill-pointers'

/** What the loop form asks for: the same fields the desktop's `researchHarness:loopStart` takes. */
export type ResearchLoopContract = {
  experiment: string
  objective: string
  metric: string
  direction: 'minimize' | 'maximize'
  maxRuns: number
  maxHours: number
  maxParallel: number
  gpuPolicy: string
}

/**
 * The coordinator's first message, sent with the loop skill's call at its top. It names the skill
 * files and CLI by absolute path too, for an agent the skills did not reach.
 */
export function researchLoopPrompt(
  harness: ResearchHarnessLocation,
  contract: ResearchLoopContract,
  objectiveEntryId: string
): string {
  const cli = `node "${harness.cli}"`
  const slug = contract.experiment
  const better = contract.direction === 'minimize' ? 'lower' : 'higher'
  const parallel =
    contract.maxParallel === 1 ? '1 run at a time' : `up to ${contract.maxParallel} runs at a time`
  const body = [
    `Run a budgeted research loop in this project. The ${RESEARCH_SKILLS.loop} skill is loaded for this job and builds on ${RESEARCH_SKILLS.core}; if either is not in this chat, read ${harness.loopSkill} and ${harness.coreSkill} first.`,
    `Before reporting a result, follow the evidence gate of the ${RESEARCH_SKILLS.review} skill (if it is not in this chat, read ${harness.verifySkill}).`,
    `Use the research harness CLI as \`${cli}\` (add --json when you parse its output).`,
    '',
    `The loop contract is already recorded as ${objectiveEntryId} in experiment ${slug}; do not record another objective.`,
    `- Objective: ${contract.objective}`,
    `- Primary metric: ${contract.metric}, ${better} is better`,
    `- Budget: at most ${contract.maxRuns} runs and ${contract.maxHours} hours, ${parallel}`,
    `- Compute policy: ${contract.gpuPolicy}`,
    '- Stop when the budget is used, the objective is met, or 3 runs in a row bring no improvement.',
    '',
    `Start with \`${cli} loop show --experiment ${slug} --json\`, \`${cli} context --experiment ${slug}\`, and \`${cli} preflight --experiment ${slug} --loop --json\`.`,
    `Launch every run with \`${cli} run exec --experiment ${slug} ...\` and record hypothesis, run, result and decision notes with \`loop note\`.`,
    `Before a result or loop conclusion, run \`${cli} verify --experiment ${slug} --json\`; checks_clear means only that automated checks found no open issue.`,
    `To wait for a run, use \`${CLI_NAME} research watch --run <experiment>/<run> --on failed,stall:30 --notify self\` and check it with \`${CLI_NAME} research status --run <experiment>/<run> --json\` when \`${CLI_NAME} research --help\` lists them; otherwise check \`run show\` at intervals.`,
    contract.maxParallel > 1
      ? "Run independent hypotheses in parallel through Aster's orchestration as the skill describes, never more than the limit above."
      : null,
    'Stop and ask me before exceeding the budget, changing the evaluation or metric, or continuing after three failed runs in a row.'
  ]
    .filter((line) => line !== null)
    .join('\n')
  return withAsterContext(
    `Run a research loop on ${slug}: ${contract.objective} (${contract.metric}, ${better} is better; at most ${contract.maxRuns} runs and ${contract.maxHours} hours).`,
    { label: `${slug} · loop contract`, body }
  )
}
