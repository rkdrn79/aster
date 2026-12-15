import { existsSync } from 'node:fs'
import path from 'node:path'
import type { z } from 'zod'
import type { ModelWorkCategory } from '../../../shared/model-work-categories'
import type { ResearchHarnessLocation } from '../../../shared/research/research-harness-results'
import type { ResearchPersonWorkerKind } from '../../../shared/research/research-inbox'
import type { ResearchWorkerTarget } from '../../../shared/rpc-contract/research-workers-params'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import { readResearchProjectCatalog } from '../research-project-catalog-read'
import type { ResearchProjectRoot } from '../research-project-files'
import type { HostWorkerProvider } from './research-host-worker-launch'

// What every kind of person-started worker is made of (docs/ASTER-MAC-OFF.md D2): the spec the
// service launches from, what a host must have to build one, and the small helpers the kinds share.

export type WorkerTarget = z.infer<typeof ResearchWorkerTarget>

export type WorkerSpec = {
  kind: ResearchPersonWorkerKind
  /** The ledger's and the Workers list's name for it. Built here, never agent text. */
  label: string
  category: ModelWorkCategory
  skill: string | null
  /** The provider to start on first; the launcher falls back to the other when it cannot. */
  provider: HostWorkerProvider
  prompt: (provider: string) => string
  /** What the worker serves, so a second start for the same thing can be told apart. */
  subject: string
  /** Records the started chat where the project keeps it (a proposal's hand-off). */
  after?: (sessionId: string) => Promise<void>
}

export type WorkerTargetDeps = {
  /** The research harness CLI this host ships, or null when it ships none. */
  harnessCli: () => string | null
  /** The person's default agent from Settings. */
  defaultAgent: () => unknown
  /** The provider a reviewer of work by `author` starts on. */
  reviewerProvider: (author: string) => HostWorkerProvider
}

/** A refusal the person reads as written; never a crash. */
export function refuse(message: string): never {
  throw new ResearchRemoteRefusal(message)
}

export function authorOf(deps: WorkerTargetDeps): HostWorkerProvider {
  return deps.defaultAgent() === 'codex' ? 'codex' : 'claude'
}

/** The harness folder next to the CLI: skills by the paths agents without Aster's skills read. */
export function harnessLocationOf(cli: string): ResearchHarnessLocation {
  const directory = path.dirname(cli)
  const review = path.join(directory, 'skills', 'aster-review', 'SKILL.md')
  return {
    directory,
    cli,
    loopSkill: path.join(directory, 'loop', 'SKILL.md'),
    coreSkill: path.join(directory, 'skills', 'aster-core', 'SKILL.md'),
    designSkill: path.join(directory, 'skills', 'aster-experiment-design', 'SKILL.md'),
    verifySkill: existsSync(review) ? review : path.join(directory, 'verify', 'SKILL.md')
  }
}

export function requireCli(deps: WorkerTargetDeps): string {
  const cli = deps.harnessCli()
  if (!cli) {
    refuse('This host ships no research harness, so it cannot start this worker.')
  }
  return cli
}

export async function catalogNames(
  root: ResearchProjectRoot
): Promise<{ experiments: Map<string, string>; runs: Map<string, string> }> {
  const experiments = new Map<string, string>()
  const runs = new Map<string, string>()
  const catalog = await readResearchProjectCatalog(root).catch(() => null)
  if (catalog?.file.status === 'present') {
    for (const experiment of catalog.file.value.experiments) {
      experiments.set(experiment.slug, experiment.name || experiment.slug)
      for (const run of experiment.runs) {
        runs.set(`${experiment.slug}/${run.id}`, run.name || run.id)
      }
    }
  }
  return { experiments, runs }
}
