import { createHash } from 'node:crypto'
import { extname } from 'node:path'
import { listAnalyses } from '../../research-harness/research-analysis.mjs'
import { runChecks } from '../../research-harness/research-checks.mjs'
import {
  readExperimentBrief,
  updateExperimentBrief
} from '../../research-harness/research-experiment-brief.mjs'
import {
  addFinding,
  listFindings,
  setFindingStatus
} from '../../research-harness/research-quality-ledger.mjs'
import {
  addRating,
  listRatings,
  summarizeRatings
} from '../../research-harness/research-ratings.mjs'
import { organizeRuns, readRunSummaries } from '../../research-harness/research-run-summary.mjs'
import { isENOENT } from '../ipc/filesystem-path-containment'
import {
  researchAnalysisListSchema,
  type ResearchAnalysisItem,
  type ResearchAnalysisList
} from '../../shared/research/research-analysis'
import {
  researchExperimentBriefResultSchema,
  type researchExperimentBriefPatchSchema,
  type ResearchExperimentBriefResult
} from '../../shared/research/research-experiment-brief'
import {
  researchCheckResultSchema,
  researchFindingListSchema,
  researchFindingSchema,
  RESEARCH_FINDING_STATUSES,
  type ResearchCheckResult,
  type ResearchFinding,
  type ResearchFindingList,
  type ResearchFindingStatus
} from '../../shared/research/research-quality-findings'
import {
  researchRunSummaryListOf,
  type ResearchRunSummaryList
} from '../../shared/research/research-run-summary'
import {
  researchSampleRatingListSchema,
  researchSampleRatingSchema,
  researchSampleRatingSummarySchema,
  type ResearchSampleRating,
  type ResearchSampleRatingSummary
} from '../../shared/research/research-sample-ratings'
import { z } from 'zod'
import { checkedResearchExperiment } from './research-project-decisions'
import {
  readResearchProjectBytes,
  researchProjectRelativePath,
  resolveResearchWorkspacePath,
  type ResearchProjectRoot
} from './research-project-files'

// One Experiment's records on the host that owns the workspace: analyses, findings, the brief,
// sample ratings and Run summaries, in the shapes the desktop's IPC returns. Writes from here are
// the person's, recorded as `by: 'user'`.

const ANALYSIS_TEXT_BYTES = 256 * 1024
const RUBRIC_BYTES = 1024 * 1024
// Why: figures load through media reads; this only hands text tables and notes over.
const ANALYSIS_TEXT_EXTENSIONS = new Set(['.md', '.txt', '.csv', '.tsv', '.json'])
const findingAddedSchema = z.object({ finding: researchFindingSchema })
const findingStatusSchema = z.object({ id: z.string(), status: z.enum(RESEARCH_FINDING_STATUSES) })
const ratingAddedSchema = z.object({ rating: researchSampleRatingSchema })
const organizedSchema = z.object({ organized: z.number().int().nonnegative() })

type Experiment = { experiment: string }

function isItem(item: ResearchAnalysisItem | null): item is ResearchAnalysisItem {
  return item !== null
}

export async function listResearchHostAnalyses(
  root: ResearchProjectRoot,
  { experiment }: Experiment
): Promise<ResearchAnalysisList> {
  await checkedResearchExperiment(root, experiment)
  const list = researchAnalysisListSchema.parse(await listAnalyses(root.path, experiment))
  return { ...list, items: list.items.filter(isItem) }
}

/** An analysis's text file (the first 256 KiB), only Markdown, text, CSV, TSV or JSON. */
export async function readResearchHostAnalysis(
  root: ResearchProjectRoot,
  path: string
): Promise<{ path: string; content: string; truncated: boolean }> {
  const file = await resolveResearchWorkspacePath(root, path)
  if (!ANALYSIS_TEXT_EXTENSIONS.has(extname(file).toLowerCase())) {
    throw new Error('Only Markdown, text, CSV, TSV, and JSON analysis files can be read.')
  }
  const read = await readResearchProjectBytes(file, ANALYSIS_TEXT_BYTES, 'start')
  if (!read) {
    throw new Error('A research file of this project is missing.')
  }
  const truncated = read.size > read.bytes.length
  // Why stream: a character cut at the limit is dropped, not garbled.
  const content = new TextDecoder('utf-8').decode(read.bytes, { stream: truncated })
  return { path, content, truncated }
}

export async function listResearchHostFindings(
  root: ResearchProjectRoot,
  input: Experiment & { status?: ResearchFindingStatus | 'all'; run?: string }
): Promise<ResearchFindingList> {
  await checkedResearchExperiment(root, input.experiment)
  return researchFindingListSchema.parse(
    await listFindings(root.path, {
      experiment: input.experiment,
      run: input.run ?? null,
      status: input.status ?? 'open'
    })
  )
}

export async function addResearchHostFinding(
  root: ResearchProjectRoot,
  input: Experiment & {
    check: string
    severity: string
    layer: string
    text: string
    runs: string[]
    samples?: string[]
    evidence?: unknown[]
  }
): Promise<{ finding: ResearchFinding }> {
  await checkedResearchExperiment(root, input.experiment)
  const { finding } = findingAddedSchema.parse(
    await addFinding(root.path, {
      experiment: input.experiment,
      check: input.check,
      severity: input.severity,
      layer: input.layer,
      text: input.text,
      runs: input.runs,
      samples: input.samples ?? [],
      evidence: input.evidence ?? [],
      createdBy: 'user'
    })
  )
  return { finding }
}

export async function setResearchHostFindingStatus(
  root: ResearchProjectRoot,
  input: Experiment & { id: string; status: ResearchFindingStatus; note: string | null }
): Promise<{ id: string; status: ResearchFindingStatus }> {
  await checkedResearchExperiment(root, input.experiment)
  return findingStatusSchema.parse(
    await setFindingStatus(root.path, {
      experiment: input.experiment,
      id: input.id,
      status: input.status,
      note: input.note || null,
      by: 'user'
    })
  )
}

export async function showResearchHostBrief(
  root: ResearchProjectRoot,
  { experiment }: Experiment
): Promise<ResearchExperimentBriefResult> {
  await checkedResearchExperiment(root, experiment)
  return researchExperimentBriefResultSchema.parse({
    experiment,
    brief: await readExperimentBrief(root.path, experiment)
  })
}

export async function updateResearchHostBrief(
  root: ResearchProjectRoot,
  input: Experiment & { patch: z.infer<typeof researchExperimentBriefPatchSchema> }
): Promise<ResearchExperimentBriefResult> {
  await checkedResearchExperiment(root, input.experiment)
  return researchExperimentBriefResultSchema.parse(
    await updateExperimentBrief(root.path, input.experiment, input.patch, { by: 'user' })
  )
}

export async function checkResearchHostExperiment(
  root: ResearchProjectRoot,
  input: Experiment & { run?: string }
): Promise<ResearchCheckResult> {
  await checkedResearchExperiment(root, input.experiment)
  return researchCheckResultSchema.parse(
    await runChecks(root.path, { experiment: input.experiment, run: input.run ?? null })
  )
}

export async function listResearchHostRatings(
  root: ResearchProjectRoot,
  input: Experiment & { run?: string; against?: string; by?: 'user' | 'agent' }
): Promise<z.infer<typeof researchSampleRatingListSchema>> {
  await checkedResearchExperiment(root, input.experiment)
  return researchSampleRatingListSchema.parse(
    await listRatings(root.path, {
      experiment: input.experiment,
      run: input.run ?? null,
      against: input.against ?? null,
      by: input.by ?? null
    })
  )
}

export async function addResearchHostRating(
  root: ResearchProjectRoot,
  input: Experiment & {
    sampleId: string
    run: string
    against: string | null
    verdict: string
    tags: string[]
    note: string | null
    blind: boolean
  }
): Promise<{ rating: ResearchSampleRating }> {
  await checkedResearchExperiment(root, input.experiment)
  const { rating } = ratingAddedSchema.parse(
    await addRating(
      root.path,
      {
        experiment: input.experiment,
        sampleId: input.sampleId,
        run: input.run,
        against: input.against,
        verdict: input.verdict,
        tags: input.tags,
        note: input.note,
        blind: input.blind,
        by: 'user'
      },
      // Why: this host's own environment may be an agent's shell; the call is the person's.
      { env: {} }
    )
  )
  return { rating }
}

export async function summarizeResearchHostRatings(
  root: ResearchProjectRoot,
  input: Experiment & { run: string; against: string | null }
): Promise<ResearchSampleRatingSummary> {
  await checkedResearchExperiment(root, input.experiment)
  return researchSampleRatingSummarySchema.parse(
    await summarizeRatings(root.path, {
      experiment: input.experiment,
      run: input.run,
      against: input.against
    })
  )
}

/** The Experiment's rubric file (at most 1 MiB) with its hash, or null when it does not exist. */
export async function readResearchHostRubric(
  root: ResearchProjectRoot,
  path: string
): Promise<{ path: string; content: string; sha256: string } | null> {
  let file: string
  try {
    file = await resolveResearchWorkspacePath(root, path)
  } catch (cause) {
    if (isENOENT(cause)) {
      return null
    }
    throw cause
  }
  const read = await readResearchProjectBytes(file, RUBRIC_BYTES + 1, 'start')
  if (!read) {
    return null
  }
  if (read.size > RUBRIC_BYTES) {
    throw new Error('The rubric is larger than 1 MiB.')
  }
  return {
    path: researchProjectRelativePath(root, file),
    content: read.bytes.toString('utf8'),
    sha256: createHash('sha256').update(read.bytes).digest('hex')
  }
}

export async function readResearchHostRunSummaries(
  root: ResearchProjectRoot,
  { experiment }: Experiment
): Promise<ResearchRunSummaryList> {
  await checkedResearchExperiment(root, experiment)
  return researchRunSummaryListOf(await readRunSummaries(root.path, experiment))
}

/** Deterministic Run summaries; organizing records nobody's judgment. */
export async function organizeResearchHostRuns(
  root: ResearchProjectRoot,
  input: { run?: string; experiment?: string }
): Promise<{ organized: number }> {
  if (Boolean(input.run) === Boolean(input.experiment)) {
    throw new Error('Organize one Run or one Experiment.')
  }
  if (input.experiment) {
    await checkedResearchExperiment(root, input.experiment)
  }
  const { organized } = organizedSchema.parse(
    await organizeRuns(root.path, { run: input.run ?? null, experiment: input.experiment ?? null })
  )
  return { organized }
}
