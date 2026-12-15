import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { layoutRelativePaths, runRelativePath } from '../../../research-harness/research-layout.mjs'
import { parseRebuttalMeta } from '../../../research-harness/research-rebuttal-model.mjs'
import {
  parseClusters,
  parsePoints,
  parsePromises
} from '../../../research-harness/research-rebuttal-points.mjs'
import { parseFollowUps } from '../../../research-harness/research-rebuttal-records.mjs'
import {
  buildReviewerOpenPrompt,
  type ReviewerPromptSnapshot
} from '../../../shared/research/worker-prompts/rebuttal-reviewer-prompts'
import { sampleJudgePrompt } from '../../../shared/research/worker-prompts/sample-judge-prompt'
import { RESEARCH_SKILLS } from '../../../shared/research/worker-prompts/skill-pointers'
import { readResearchHostRubric, showResearchHostBrief } from '../research-host-records-experiment'
import { resolveResearchWorkspacePath, type ResearchProjectRoot } from '../research-project-files'
import type { HostWorkerProvider } from './research-host-worker-launch'
import {
  authorOf,
  catalogNames,
  refuse,
  requireCli,
  type WorkerSpec,
  type WorkerTarget,
  type WorkerTargetDeps
} from './research-worker-spec'

// The two kinds of person-started worker that read the project's Runs and rebuttal: the sample
// judge and the simulated reviewers (docs/ASTER-MAC-OFF.md D2). The others are in
// research-worker-targets.ts.

// ---------------------------------------------------------------------------------------------

const JUDGE_PROVIDERS: Record<HostWorkerProvider, string> = {
  claude: 'claude-code',
  codex: 'codex'
}

async function judgedRun(
  root: ResearchProjectRoot,
  names: Map<string, string>,
  reference: string
): Promise<{ ref: string; experiment: string; name: string; outputsPath: string | null }> {
  const slash = reference.indexOf('/')
  if (slash <= 0 || !names.has(reference)) {
    refuse(`There is no Run ${reference} in this project.`)
  }
  const experiment = reference.slice(0, slash)
  const run = reference.slice(slash + 1)
  const outputs = path.join(root.path, runRelativePath(root.path, experiment, run), 'outputs.jsonl')
  const present = await stat(outputs).then(
    (details) => details.isFile(),
    () => false
  )
  return {
    ref: reference,
    experiment,
    name: names.get(reference) ?? run,
    outputsPath: present ? outputs : null
  }
}

async function briefRubric(
  root: ResearchProjectRoot,
  experiment: string
): Promise<{ rubric: string | null; rubricIssue: string | null }> {
  try {
    const { brief } = await showResearchHostBrief(root, { experiment })
    if (!brief?.rubric) {
      return { rubric: null, rubricIssue: `The brief of ${experiment} names no rubric.` }
    }
    const file = await readResearchHostRubric(root, brief.rubric)
    return file
      ? { rubric: file.path, rubricIssue: null }
      : { rubric: null, rubricIssue: `The brief names ${brief.rubric}, but that file is missing.` }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    return {
      rubric: null,
      rubricIssue: `The brief of ${experiment} could not be read: ${message}`
    }
  }
}

export async function sampleJudgeSpec(
  root: ResearchProjectRoot,
  target: Extract<WorkerTarget, { kind: 'sample-judge' }>,
  deps: WorkerTargetDeps
): Promise<WorkerSpec> {
  if (target.mode === 'pairwise' && target.runs.length !== 2) {
    refuse('Judging one Run against another takes exactly two Runs.')
  }
  const cli = requireCli(deps)
  const names = await catalogNames(root)
  const runs = await Promise.all(
    target.runs.map((reference) => judgedRun(root, names.runs, reference))
  )
  const [first, second] = runs
  const judged =
    target.mode === 'pairwise' && first && second
      ? ({ mode: 'pairwise', a: first, b: second } as const)
      : ({ mode: 'single', runs } as const)
  const experiment = judged.mode === 'pairwise' ? judged.b.experiment : target.experiment
  const rubric = await briefRubric(root, experiment)
  return {
    kind: 'sample-judge',
    label: `Judge · ${experiment}`,
    category: 'analysis',
    skill: null,
    provider: authorOf(deps),
    prompt: (provider) =>
      sampleJudgePrompt({
        cli,
        provider: JUDGE_PROVIDERS[provider === 'codex' ? 'codex' : 'claude'],
        ...rubric,
        target: judged
      }),
    subject: `sample-judge:${target.runs.join(',')}`
  }
}

// ---------------------------------------------------------------------------------------------

async function readText(root: ResearchProjectRoot, relative: string): Promise<string | null> {
  try {
    return await readFile(await resolveResearchWorkspacePath(root, relative), 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null
    }
    throw error
  }
}

/** The rebuttal as the reviewer prompts read it: the bundle, the reviews and the later replies. */
export async function readRebuttalForReviewers(
  root: ResearchProjectRoot,
  slug: string
): Promise<ReviewerPromptSnapshot> {
  const directory = `${layoutRelativePaths(root.path).root}/rebuttal/${slug}`
  const metaText = await readText(root, `${directory}/rebuttal.json`)
  if (metaText === null) {
    refuse(`There is no rebuttal ${slug} in this project.`)
  }
  const meta = parseRebuttalMeta(JSON.parse(metaText))
  const reviews: Record<string, string> = {}
  for (const reviewer of meta.reviewers) {
    reviews[reviewer.id] = (await readText(root, `${directory}/reviews/${reviewer.id}.md`)) ?? ''
  }
  const json = async (file: string): Promise<unknown> => {
    const text = await readText(root, `${directory}/${file}`)
    return text === null ? [] : JSON.parse(text)
  }
  // Why tolerant: a file that does not validate leaves its part empty; the page says so, and the
  // reviewer's brief needs only the review and the later replies.
  const attempt = async <T>(read: () => Promise<T>, fallback: T): Promise<T> =>
    read().catch(() => fallback)
  const followUps = await attempt(
    async () => parseFollowUps(await json('followups.json'), { reviewers: meta.reviewers }),
    []
  )
  const points = await attempt(
    async () =>
      parsePoints(await json('points.json'), { reviewers: meta.reviewers, reviews, followUps }),
    []
  )
  const clusters = await attempt(
    async () =>
      parseClusters(await json('clusters.json'), { pointIds: points.map((point) => point.id) }),
    []
  )
  const promises = await attempt(
    async () =>
      parsePromises(await json('promises.json'), {
        clusterIds: clusters.map((cluster) => cluster.id)
      }),
    []
  )
  return {
    bundle: { meta, points, clusters, promises },
    reviews,
    followUps,
    folderPath: path.join(root.path, directory)
  }
}

export async function rebuttalReviewerSpecs(
  root: ResearchProjectRoot,
  target: Extract<WorkerTarget, { kind: 'rebuttal-reviewers' }>,
  deps: WorkerTargetDeps
): Promise<WorkerSpec[]> {
  const snapshot = await readRebuttalForReviewers(root, target.rebuttal)
  const known = new Set(snapshot.bundle.meta.reviewers.map((reviewer) => reviewer.id))
  const reviewers = [...new Set(target.reviewers)]
  for (const reviewer of reviewers) {
    if (!known.has(reviewer)) {
      refuse(`Rebuttal ${target.rebuttal} has no reviewer ${reviewer}.`)
    }
  }
  // Why another provider: a simulated reviewer judges the replies of the agent that wrote them.
  const provider = deps.reviewerProvider(authorOf(deps))
  return reviewers.map((reviewerId): WorkerSpec => ({
    kind: 'rebuttal-reviewers',
    label: `Simulated ${reviewerId}`,
    category: 'review-cross',
    skill: RESEARCH_SKILLS.rebuttal,
    provider,
    prompt: () => buildReviewerOpenPrompt(snapshot, reviewerId),
    subject: `rebuttal-reviewer:${target.rebuttal}/${reviewerId}`
  }))
}
