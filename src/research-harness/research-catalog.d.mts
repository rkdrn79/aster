/** One record read the way a catalog scan reads it: the parsed object, or why it was skipped. */
export type CatalogRecordRead =
  | { value: Record<string, unknown>; error?: undefined }
  | { error: string; value?: undefined }

/** How a catalog scan reaches the disk; a host can pass a cached one. */
export type CatalogFileReader = {
  subdirectories(target: string): Promise<string[]>
  readRecord(target: string): Promise<CatalogRecordRead>
  isRegularFile(target: string): Promise<boolean>
}

export const catalogFileReader: CatalogFileReader

/** The project's catalog file (`.aster/project.json`, or `research/project.json` before ADR-004). */
export function catalogPath(project: string): string

/**
 * Serves every reader-less `readCatalog` in this process from `read` (a copy per call) and every
 * `readCatalogView` from `view` (shared, read-only); null restores disk scans.
 */
export function setSharedCatalogRead(
  read: ((project: string) => Promise<unknown>) | null,
  view?: (project: string) => Promise<unknown>
): void

/**
 * The catalog in its v1 shape, wherever the project's layout keeps it; `unknown` because callers
 * validate it. Throws a HarnessError with code `project_not_found` when the project has none.
 */
export function readCatalog(project: string, reader?: CatalogFileReader): Promise<unknown>

/** Runs read-only `task` with one `readCatalogView` read per project shared inside it. */
export function withCatalogSnapshot<T>(task: () => Promise<T>): Promise<T>

/** `readCatalog` without a copy when a Run index is installed; never change what it returns. */
export function readCatalogView(project: string): Promise<unknown>

/** `--project` resolved against `cwd`, else the nearest folder at or above `cwd` with a catalog. */
export function resolveProjectRoot(explicitPath: string | undefined, cwd?: string): Promise<string>
