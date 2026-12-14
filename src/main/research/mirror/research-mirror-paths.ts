import { lstat, mkdir, realpath } from 'node:fs/promises'
import { posix } from 'node:path'
import {
  REMOTE_RUN_DIRECTORY,
  remoteProjectFolderName
} from '../../../shared/research/research-remote-run'
import type { ResearchMirror } from '../../../shared/research/research-mirror'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'

/**
 * Where a mirror may write on the target, and the checks that keep every path inside its base.
 * Paths are built here from the registration, never taken from the request, and each one is
 * checked again after links are resolved, since the code a Run brings may contain links.
 */

export function isInsideBase(path: string, base: string): boolean {
  const root = posix.normalize(base).replace(/\/+$/, '')
  const target = posix.normalize(path)
  return target === root || target.startsWith(`${root}/`)
}

/** `<base>/.aster-remote/<project>`: the folder every Run of this mirror goes under. */
export function mirrorProjectDirectory(mirror: Pick<ResearchMirror, 'base' | 'project'>): string {
  return `${mirror.base.replace(/\/+$/, '')}/${REMOTE_RUN_DIRECTORY}/${remoteProjectFolderName(mirror.project.homePath)}`
}

export function mirrorRunDirectory(
  mirror: Pick<ResearchMirror, 'base' | 'project'>,
  runId: string
): string {
  return `${mirrorProjectDirectory(mirror)}/${runId}`
}

function escape(path: string, base: string): ResearchRemoteRefusal {
  return new ResearchRemoteRefusal(
    `${path} is outside this mirror's folder ${base}; the Run was refused.`
  )
}

/** Resolves links in `path` (or its nearest existing parent) and refuses anything outside `base`. */
export async function assertResolvedInsideBase(path: string, base: string): Promise<string> {
  if (!isInsideBase(path, base)) {
    throw escape(path, base)
  }
  const realBase = await realpath(base)
  let probe = posix.normalize(path)
  let rest = ''
  for (;;) {
    try {
      const resolved = await realpath(probe)
      const full = rest ? posix.join(resolved, rest) : resolved
      if (!isInsideBase(full, realBase)) {
        throw escape(path, base)
      }
      return full
    } catch (error) {
      if (error instanceof ResearchRemoteRefusal) {
        throw error
      }
      const parent = posix.dirname(probe)
      if (parent === probe) {
        throw escape(path, base)
      }
      rest = rest ? posix.join(posix.basename(probe), rest) : posix.basename(probe)
      probe = parent
    }
  }
}

/**
 * Makes a Run's folder, new: a folder already there means this Run was sent before (or a replay
 * of it), so it is refused instead of written into.
 */
export async function createFreshRunDirectory(
  mirror: Pick<ResearchMirror, 'base' | 'project'>,
  runId: string
): Promise<string> {
  const parent = mirrorProjectDirectory(mirror)
  await assertResolvedInsideBase(parent, mirror.base)
  await mkdir(parent, { recursive: true, mode: 0o700 })
  await assertResolvedInsideBase(parent, mirror.base)
  const directory = mirrorRunDirectory(mirror, runId)
  try {
    await mkdir(directory, { mode: 0o700 })
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
      throw new ResearchRemoteRefusal(`Run ${runId} was already sent to this mirror.`)
    }
    throw error
  }
  return directory
}

/** The Run's folder as it was made: a real folder, not a link, inside the base. */
export async function existingRunDirectory(
  mirror: Pick<ResearchMirror, 'base' | 'project'>,
  runId: string
): Promise<string | null> {
  const directory = mirrorRunDirectory(mirror, runId)
  try {
    const stats = await lstat(directory)
    if (!stats.isDirectory()) {
      throw escape(directory, mirror.base)
    }
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null
    }
    throw error
  }
  await assertResolvedInsideBase(directory, mirror.base)
  return directory
}
