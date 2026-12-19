import { realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { RESEARCH_PROJECT_API_VERSION } from '../../shared/research/research-project-api'
import {
  parseResearchTokenSince,
  type ResearchProjectTokenUsageResult
} from '../../shared/research/research-token-usage-api'
import { encodeClaudeProjectPaths } from '../ai-vault/claude-project-dir-encoding'
import { claudeProjectsRootDirs } from '../ai-vault/session-scanner-roots'
import {
  readResearchProjectCatalog,
  readResearchProjectRunManifest,
  researchProjectRunFiles,
  RESEARCH_PROJECT_JSON_MAX_BYTES
} from './research-project-catalog-read'
import type { ResearchProjectRoot } from './research-project-files'
import {
  scanTranscriptDir,
  tokenLedgerCacheRoot,
  type ScannedTranscript
} from './research-token-ledger'
import { aggregateTokenUsage, type ResearchTokenRunLaunch } from './research-token-usage-aggregate'

/** Parse work one read may do; a read that runs out reports `complete: false` and resumes next time. */
const PARSE_BUDGET_MS = 25_000
const PARSE_BUDGET_BYTES = 4 * 1024 * 1024 * 1024
const MAX_RUN_MANIFESTS = 2000
const MANIFEST_READS_AT_ONCE = 16

// Why a narrow schema: only the launching session and the start time matter here, and one odd
// field elsewhere in run.json must not drop the Run.
const runLaunchSchema = z.object({
  agent: z
    .object({ providerSessionId: z.string().min(1).nullable().optional().catch(null) })
    .nullable()
    .optional()
    .catch(null),
  launch: z
    .object({ startedAt: z.string().nullable().optional().catch(null) })
    .nullable()
    .optional()
    .catch(null),
  harness: z
    .object({ createdAt: z.string().nullable().optional().catch(null) })
    .nullable()
    .optional()
    .catch(null),
  execution: z
    .object({ observedAt: z.string().nullable().optional().catch(null) })
    .nullable()
    .optional()
    .catch(null)
})

export type ResearchTokenUsageReadOptions = {
  /** Claude Code `projects` folders to look in; defaults to this host's. */
  projectsDirs?: readonly string[]
  cacheRoot?: string
  now?: number
  budgetMs?: number
}

/** Claude Code's folders for sessions started in the project root, under each `projects` folder. */
export async function findProjectTranscriptDirs(
  projectPaths: readonly string[],
  projectsDirs: readonly string[]
): Promise<string[]> {
  const names = [...new Set(projectPaths.flatMap((path) => encodeClaudeProjectPaths(path)))]
  const found: string[] = []
  const seen = new Set<string>()
  for (const projectsDir of projectsDirs) {
    for (const name of names) {
      const dir = join(projectsDir, name)
      try {
        if (!(await stat(dir)).isDirectory()) {
          continue
        }
        const real = await realpath(dir)
        if (!seen.has(real)) {
          seen.add(real)
          found.push(dir)
        }
      } catch {
        // Absent under this projects folder.
      }
    }
  }
  return found
}

function launchTime(value: z.infer<typeof runLaunchSchema>): number {
  const text = value.launch?.startedAt ?? value.harness?.createdAt ?? value.execution?.observedAt
  const time = Date.parse(text ?? '')
  return Number.isFinite(time) ? time : 0
}

/** Every catalog Run whose run.json records the Claude Code session that launched it. */
async function readRunLaunches(root: ResearchProjectRoot): Promise<{
  catalog: ResearchProjectTokenUsageResult['catalog']
  launches: ResearchTokenRunLaunch[]
  names: Map<string, string>
}> {
  const catalog = await readResearchProjectCatalog(root)
  const names = new Map<string, string>()
  if (catalog.file.status !== 'present') {
    return { catalog: catalog.file.status, launches: [], names }
  }
  const runs = catalog.file.value.experiments.flatMap((experiment) => {
    names.set(experiment.slug, experiment.name)
    return experiment.runs.map((run) => ({ slug: experiment.slug, run }))
  })
  // Why newest first: when a project has more Runs than the cap, recent work matters most.
  const wanted = runs.toReversed().slice(0, MAX_RUN_MANIFESTS)
  const launches: ResearchTokenRunLaunch[] = []
  for (let index = 0; index < wanted.length; index += MANIFEST_READS_AT_ONCE) {
    const batch = wanted.slice(index, index + MANIFEST_READS_AT_ONCE)
    const read = await Promise.all(
      batch.map(async ({ slug, run }) => {
        const files = researchProjectRunFiles(root, slug, run.id, run)
        const file = await readResearchProjectRunManifest(
          root,
          files.manifest,
          RESEARCH_PROJECT_JSON_MAX_BYTES
        )
        const parsed = file.status === 'present' ? runLaunchSchema.safeParse(file.value) : null
        const sessionId = parsed?.success ? parsed.data.agent?.providerSessionId : null
        return sessionId && parsed?.success
          ? { sessionId, experiment: slug, run: run.id, at: launchTime(parsed.data) }
          : null
      })
    )
    for (const launch of read) {
      if (launch) {
        launches.push(launch)
      }
    }
  }
  return { catalog: catalog.file.status, launches, names }
}

/**
 * What the Claude Code sessions started in this project spent, from their transcripts on this
 * host, tied to Experiments and Runs through the session ID each run.json records.
 */
export async function readResearchProjectTokenUsage(
  root: ResearchProjectRoot,
  params: { since?: string; utcOffsetMinutes?: number },
  options: ResearchTokenUsageReadOptions = {}
): Promise<ResearchProjectTokenUsageResult> {
  const now = options.now ?? Date.now()
  const sinceMs = parseResearchTokenSince(params.since, now)
  const projectPaths = [root.path, ...(root.registeredPath ? [root.registeredPath] : [])]
  const dirs = await findProjectTranscriptDirs(
    projectPaths,
    options.projectsDirs ?? claudeProjectsRootDirs({})
  )
  const { catalog, launches, names } = await readRunLaunches(root)
  if (!dirs.length) {
    return {
      version: RESEARCH_PROJECT_API_VERSION,
      catalog,
      usage: { status: 'absent' },
      readAt: new Date().toISOString()
    }
  }
  const budget = {
    deadline: Date.now() + (options.budgetMs ?? PARSE_BUDGET_MS),
    bytesLeft: PARSE_BUDGET_BYTES
  }
  const cacheRoot = options.cacheRoot ?? tokenLedgerCacheRoot()
  const transcripts: ScannedTranscript[] = []
  let bytes = 0
  let pendingBytes = 0
  for (const dir of dirs) {
    const scan = await scanTranscriptDir(dir, budget, cacheRoot)
    transcripts.push(...scan.transcripts)
    bytes += scan.bytes
    pendingBytes += scan.pendingBytes
  }
  const aggregate = aggregateTokenUsage(transcripts, launches, {
    sinceMs,
    now,
    utcOffsetMinutes: params.utcOffsetMinutes ?? 0,
    experimentNames: names
  })
  return {
    version: RESEARCH_PROJECT_API_VERSION,
    catalog,
    usage: {
      status: 'present',
      value: {
        sources: dirs,
        files: transcripts.length,
        bytes,
        ...aggregate,
        complete: pendingBytes === 0,
        pendingBytes
      }
    },
    readAt: new Date().toISOString()
  }
}
