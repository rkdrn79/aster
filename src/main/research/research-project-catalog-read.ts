import { join } from 'node:path'
import { z } from 'zod'
import {
  layoutRelativePaths,
  safeExperimentSlug,
  safeIdentifier
} from '../../research-harness/research-layout.mjs'
import {
  researchProjectCatalogSchema,
  researchProjectRecordedArtifactSchema,
  type ResearchProjectCatalog,
  type ResearchProjectCatalogRun,
  type ResearchProjectFile
} from '../../shared/research/research-project-api'
import { isENOENT } from '../ipc/filesystem-path-containment'
import {
  readResearchProjectJson,
  resolveResearchProjectPath,
  unreadableResearchProjectFile,
  type ResearchProjectRoot
} from './research-project-files'
import { indexedRecord, readIndexedCatalog } from './research-run-index'

// Same cap as research-run-files.ts.
export const RESEARCH_PROJECT_JSON_MAX_BYTES = 256 * 1024

const nullableText = z.string().nullable().catch(null)
// Why separate from researchRunManifestSchema: that one drops `artifacts`, which the harness writes.
export const researchRunManifestArtifactsSchema = z.object({
  artifacts: z
    .object({
      log: nullableText,
      files: z.array(researchProjectRecordedArtifactSchema.nullable().catch(null)).catch([])
    })
    .nullable()
    .catch(null)
})

export type ResearchProjectCatalogRead = {
  file: ResearchProjectFile<ResearchProjectCatalog>
  skipped: number
}

function passes(check: () => unknown): boolean {
  try {
    check()
    return true
  } catch {
    return false
  }
}

/** Experiment and Run names checked with the harness's own rules, so its folders always resolve. */
export function checkedResearchRunName(
  experiment: string,
  run: string
): { slug: string; runId: string } {
  return { slug: safeExperimentSlug(experiment), runId: safeIdentifier(run, 'Run ID') }
}

// Why memoized by the raw catalog: the index hands back the same object while nothing changed,
// and checking thousands of Runs against the schema on every read cost more than the scan.
const checkedCatalogs = new WeakMap<object, ResearchProjectCatalogRead>()
/** Projects whose Experiments folder leads outside the workspace: their Runs are read the checked
 *  way, file by file, never handed out from the index. */
const linkedExperimentFolders = new Set<string>()

async function noteExperimentsFolder(root: ResearchProjectRoot): Promise<void> {
  try {
    await resolveResearchProjectPath(root, layoutRelativePaths(root.path).experiments)
    linkedExperimentFolders.delete(root.path)
  } catch (error) {
    if (isENOENT(error)) {
      linkedExperimentFolders.delete(root.path)
    } else {
      linkedExperimentFolders.add(root.path)
    }
  }
}

/** The catalog (project.json) without the entries whose slug or Run ID the harness would refuse. */
export async function readResearchProjectCatalog(
  root: ResearchProjectRoot
): Promise<ResearchProjectCatalogRead> {
  const catalog = layoutRelativePaths(root.path).catalog
  let raw: unknown
  try {
    // Why check first: the harness reads the layout as found and would follow a linked records folder.
    await resolveResearchProjectPath(root, catalog)
    await noteExperimentsFolder(root)
    raw = await readIndexedCatalog(root.path)
  } catch (error) {
    const absent =
      isENOENT(error) ||
      (error instanceof Error && Reflect.get(error, 'code') === 'project_not_found')
    return {
      file: absent ? { status: 'absent' } : unreadableResearchProjectFile(error),
      skipped: 0
    }
  }
  const memo = raw && typeof raw === 'object' ? checkedCatalogs.get(raw) : undefined
  if (memo) {
    return memo
  }
  const checked = checkCatalog(raw, catalog)
  if (raw && typeof raw === 'object') {
    checkedCatalogs.set(raw, checked)
  }
  return checked
}

function checkCatalog(raw: unknown, catalog: string): ResearchProjectCatalogRead {
  const parsed = researchProjectCatalogSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      file: { status: 'unreadable', reason: `Unsupported ${catalog} schema.` },
      skipped: 0
    }
  }
  let skipped = 0
  const experiments = parsed.data.experiments.flatMap((experiment) => {
    if (!experiment || !passes(() => safeExperimentSlug(experiment.slug))) {
      skipped += 1
      return []
    }
    const runs = experiment.runs.filter((run): run is ResearchProjectCatalogRun => {
      const safe = run !== null && passes(() => safeIdentifier(run.id, 'Run ID'))
      skipped += safe ? 0 : 1
      return safe
    })
    return [{ ...experiment, runs }]
  })
  return { file: { status: 'present', value: { ...parsed.data, experiments } }, skipped }
}

export function findResearchProjectCatalogRun(
  catalog: ResearchProjectCatalogRead,
  slug: string,
  runId: string
): ResearchProjectCatalogRun | null {
  return catalog.file.status === 'present'
    ? (catalog.file.value.experiments
        .find((experiment) => experiment.slug === slug)
        ?.runs.find((run) => run.id === runId) ?? null)
    : null
}

// Why remembered briefly: the layout check is a synchronous stat, and readers that walk thousands
// of Runs asked for it once per Run on the main thread.
const LAYOUT_MEMO_MS = 1_000
const experimentsFolders = new Map<string, { folder: string; at: number }>()

function experimentsFolder(projectPath: string): string {
  const now = Date.now()
  const memo = experimentsFolders.get(projectPath)
  if (memo && now - memo.at < LAYOUT_MEMO_MS) {
    return memo.folder
  }
  const folder = layoutRelativePaths(projectPath).experiments
  experimentsFolders.set(projectPath, { folder, at: now })
  return folder
}

/** A Run's project-relative files: the catalog's paths when it lists the Run, else the harness layout. */
export function researchProjectRunFiles(
  root: ResearchProjectRoot,
  slug: string,
  runId: string,
  entry: ResearchProjectCatalogRun | null
): { dir: string; manifest: string; metrics: string; log: string | null } {
  const { slug: safeSlug, runId: safeRun } = checkedResearchRunName(slug, runId)
  const dir = `${experimentsFolder(root.path)}/${safeSlug}/runs/${safeRun}`
  return {
    dir,
    manifest: entry?.manifest ?? `${dir}/run.json`,
    metrics: entry?.metrics ?? `${dir}/metrics.jsonl`,
    log: entry?.log ?? null
  }
}

/**
 * A Run's run.json as the catalog read just before this found it, else read from disk. Call it
 * after `readResearchProjectCatalog`, so the index has checked the file.
 */
export async function readResearchProjectRunManifest(
  root: ResearchProjectRoot,
  relativePath: string,
  maxBytes: number,
  onRead?: (bytes: number) => void
): Promise<ResearchProjectFile<unknown>> {
  const cached = indexedRunManifest(root, relativePath, maxBytes)
  if (cached) {
    onRead?.(cached.size)
    return { status: 'present', value: cached.value }
  }
  return readResearchProjectJson(root, relativePath, maxBytes, onRead)
}

/** run.json as the latest catalog read of `root` found it; null when it did not read it. */
export function indexedRunManifest(
  root: ResearchProjectRoot,
  relativePath: string,
  maxBytes: number
): { value: Record<string, unknown>; size: number } | null {
  return linkedExperimentFolders.has(root.path)
    ? null
    : indexedRecord(root.path, join(root.path, relativePath), maxBytes)
}
