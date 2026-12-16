import { z } from 'zod'
import { quotePosixShell, quotePosixShellUnlessPlain } from '../shell-argument-quoting'
import { SLURM_JOB_ID_PATTERN } from './research-slurm-actions'

export const researchSlurmJobLogParamsSchema = z.object({
  targetId: z.string().min(1).max(512),
  dial: z.boolean().optional(),
  jobId: z.string().regex(SLURM_JOB_ID_PATTERN)
})

export type ResearchSlurmJobLogParams = z.infer<typeof researchSlurmJobLogParamsSchema>

/** What the host says about where a job writes, read-only. `home` is the login user's `$HOME`. */
export type ResearchSlurmJobLogResult =
  | { ok: true; path: string; home: string | null }
  | { ok: false; message: string }

const HOME_MARKER = '@@HOME='

/** `scontrol show job` only reads; the marker line carries `$HOME` so the check needs no 2nd call. */
export function buildSlurmJobLogCommand(jobId: string): string {
  return `scontrol show job ${quotePosixShell(jobId)} 2>&1; printf '\\n${HOME_MARKER}%s\\n' "$HOME"`
}

export function parseSlurmJobLogOutput(output: string): ResearchSlurmJobLogResult {
  const lines = output.split(/\r?\n/)
  const homeLine = lines.find((line) => line.startsWith(HOME_MARKER))
  const home = homeLine ? homeLine.slice(HOME_MARKER.length).trim() || null : null
  const stdout = lines
    .map((line) => /^\s*StdOut=(.*)$/.exec(line)?.[1]?.trim())
    .find((value): value is string => Boolean(value))
  if (stdout) {
    return { ok: true, path: stdout, home }
  }
  const said = lines
    .filter((line) => line.trim() && !line.startsWith(HOME_MARKER))
    .slice(-2)
    .join(' · ')
    .slice(0, 300)
  return { ok: false, message: said || 'The scheduler did not report a log file for this job.' }
}

export type SlurmLogPathVerdict =
  | { ok: true; path: string }
  | { ok: false; reason: 'empty' | 'relative' | 'pattern' | 'control' | 'outside' }

function normalizePosixPath(path: string): string | null {
  const parts: string[] = []
  for (const part of path.split('/')) {
    if (part === '' || part === '.') {
      continue
    }
    if (part === '..') {
      if (parts.pop() === undefined) {
        return null
      }
      continue
    }
    parts.push(part)
  }
  return `/${parts.join('/')}`
}

function isInsideFolder(path: string, folder: string): boolean {
  return folder !== '/' && (path === folder || path.startsWith(`${folder}/`))
}

/**
 * Whether Aster may follow this log in a terminal: an absolute file path with no unresolved
 * scheduler pattern, inside the user's home or one of their project folders on that host.
 */
export function checkSlurmLogPath(
  rawPath: string,
  allowed: { home: string | null; folders: readonly string[] }
): SlurmLogPathVerdict {
  const raw = rawPath.trim()
  if (!raw) {
    return { ok: false, reason: 'empty' }
  }
  // Why: a newline or NUL would end the command line the terminal is given.
  if (/[\0\r\n]/.test(raw)) {
    return { ok: false, reason: 'control' }
  }
  if (!raw.startsWith('/')) {
    return { ok: false, reason: 'relative' }
  }
  // Why: scontrol leaves %N, %t and the like unexpanded, so the file they name is not known.
  if (raw.includes('%')) {
    return { ok: false, reason: 'pattern' }
  }
  const path = normalizePosixPath(raw)
  if (!path || path === '/') {
    return { ok: false, reason: 'outside' }
  }
  const roots = [allowed.home, ...allowed.folders]
    .map((root) => (root?.startsWith('/') ? normalizePosixPath(root) : null))
    .filter((root): root is string => root !== null)
  return roots.some((root) => isInsideFolder(path, root))
    ? { ok: true, path }
    : { ok: false, reason: 'outside' }
}

/** The command a Terminal panel runs to follow the log; the path is quoted for the host's shell. */
export function buildSlurmLogTailCommand(path: string): string {
  return `tail -n 200 -f ${quotePosixShellUnlessPlain(path)}`
}
