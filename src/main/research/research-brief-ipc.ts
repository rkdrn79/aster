import { z } from 'zod'
import {
  researchExperimentBriefPatchSchema,
  researchExperimentBriefResultSchema,
  type ResearchExperimentBriefResult
} from '../../shared/research/research-experiment-brief'
import {
  researchCheckResultSchema,
  type ResearchCheckResult
} from '../../shared/research/research-quality-findings'
import { authorizedProjectPath, callHarness, handle } from './research-harness-ipc'

const BRIEF_MODULE = 'research-experiment-brief.mjs'
// Same limits as the harness, so a refused request never reaches experiment.json.
const EXPERIMENT_SLUG = /^[\p{L}\p{N}][\p{L}\p{N}-]{0,63}$/u

const experimentSchema = z
  .object({
    workspacePath: z.string().min(1).max(4096),
    experiment: z.string().regex(EXPERIMENT_SLUG)
  })
  .strict()
const updateSchema = experimentSchema.extend({ patch: researchExperimentBriefPatchSchema }).strict()
const checkSchema = experimentSchema
  .extend({ run: z.string().trim().min(1).max(160).optional() })
  .strict()

/** The app edits briefs only as the user; agents use `brief set` in the harness CLI. */
export function registerResearchBriefIpcHandlers(): void {
  handle(
    'researchBrief:show',
    experimentSchema,
    async (input): Promise<ResearchExperimentBriefResult> => {
      const project = await authorizedProjectPath(input.workspacePath)
      return researchExperimentBriefResultSchema.parse({
        experiment: input.experiment,
        brief: await callHarness(BRIEF_MODULE, 'readExperimentBrief', project, input.experiment)
      })
    }
  )
  handle(
    'researchBrief:update',
    updateSchema,
    async (input): Promise<ResearchExperimentBriefResult> =>
      researchExperimentBriefResultSchema.parse(
        await callHarness(
          BRIEF_MODULE,
          'updateExperimentBrief',
          await authorizedProjectPath(input.workspacePath),
          input.experiment,
          input.patch,
          { by: 'user' }
        )
      )
  )
  handle('researchBrief:check', checkSchema, async (input): Promise<ResearchCheckResult> =>
    researchCheckResultSchema.parse(
      await callHarness(
        'research-checks.mjs',
        'runChecks',
        await authorizedProjectPath(input.workspacePath),
        { experiment: input.experiment, run: input.run ?? null }
      )
    )
  )
}
