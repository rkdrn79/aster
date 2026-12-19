import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isDescendantOrEqual } from '../ipc/filesystem-path-containment'
import { readResearchProject } from './research-project-overview'
import type { ResearchProjectRoot } from './research-project-files'
import { resetResearchRunIndexesForTests } from './research-run-index'

const DEMO_RUN = join(
  process.cwd(),
  'examples/research-harness-demo/.aster/experiments/lora-rank-ablation/runs/rank-16/run.json'
)

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

let parent: string
let project: string
let root: ResearchProjectRoot

async function writeExperiment(folder: string): Promise<void> {
  const run = join(folder, 'sweep', 'runs', 'run-1')
  await mkdir(run, { recursive: true })
  await writeFile(
    join(folder, 'sweep', 'experiment.json'),
    JSON.stringify({ schemaVersion: 1, slug: 'sweep', name: 'Sweep', createdAt: '2026-12-01' })
  )
  // The demo project's run.json, which matches the manifest schema in full.
  const manifest: unknown = JSON.parse(await readFile(DEMO_RUN, 'utf8'))
  await writeFile(
    join(run, 'run.json'),
    JSON.stringify({ ...(isRecord(manifest) ? manifest : {}), externalRunId: 'run-1' })
  )
}

beforeEach(async () => {
  resetResearchRunIndexesForTests()
  parent = await realpath(await mkdtemp(join(tmpdir(), 'aster-catalog-read-')))
  project = join(parent, 'project')
  await mkdir(join(project, '.aster'), { recursive: true })
  await writeFile(join(project, '.aster', 'project.json'), JSON.stringify({ schemaVersion: 2 }))
  // Like the runtime's: canonical paths, and nothing outside the workspace.
  root = {
    path: project,
    authorize: async (path) => {
      const real = await realpath(path)
      if (!isDescendantOrEqual(real, project)) {
        throw new Error('outside the allowed roots')
      }
      return real
    }
  }
})

afterEach(async () => {
  resetResearchRunIndexesForTests()
  await rm(parent, { recursive: true, force: true })
})

describe('Run manifests served from the Run index', () => {
  it('serves the overview the run.json the catalog read found', async () => {
    await writeExperiment(join(project, '.aster', 'experiments'))
    const overview = await readResearchProject(root)
    expect(overview.experiments[0]?.latestRun).toMatchObject({ id: 'run-1', state: 'succeeded' })
  })

  it('does not hand out run.json from an Experiments folder that leads out of the workspace', async () => {
    const outside = join(parent, 'outside')
    await writeExperiment(outside)
    await symlink(outside, join(project, '.aster', 'experiments'), 'junction')
    const overview = await readResearchProject(root)
    expect(overview.experiments[0]?.latestRun).toMatchObject({
      id: 'run-1',
      state: 'unknown',
      manifest: 'unreadable'
    })
  })
})
