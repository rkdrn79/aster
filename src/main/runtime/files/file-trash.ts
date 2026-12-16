import { readdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { RuntimeFileCommandHost } from './file-command-host'
import { assertRuntimeFileMutationExpectation } from './file-mutation-expectation'
import { requireRuntimeFileProvider, resolveFileExplorerPath } from './file-target'
import { joinWorktreeRelativePath, normalizeRuntimeRelativePath } from '../runtime-relative-paths'
import {
  PROJECT_TRASH_DIR,
  PROJECT_TRASH_KEEP_MS,
  isProjectTrashPath,
  parseProjectTrashStamp,
  projectTrashStamp
} from '../../../shared/file-trash'

type RuntimeFileTrashHost = Pick<
  RuntimeFileCommandHost,
  'requireStore' | 'resolveRuntimeFileTarget'
>

export type FileTrashResult = {
  /** Project-relative, forward slashes: where the item now is, for Undo. */
  trashedRelativePath: string
}

export class RuntimeFileTrash {
  private lastStampMs = 0
  private stampRepeat = 0

  constructor(private readonly host: RuntimeFileTrashHost) {}

  /** A stamp no other trash in this process shares, so two deletes in one millisecond keep apart. */
  private nextStamp(now: Date): string {
    this.stampRepeat = now.getTime() === this.lastStampMs ? this.stampRepeat + 1 : 0
    this.lastStampMs = now.getTime()
    return projectTrashStamp(now) + (this.stampRepeat > 0 ? `-${this.stampRepeat}` : '')
  }

  async trashFileExplorerPath(
    worktreeSelector: string,
    relativePath: string,
    expectedSshConnectionGeneration?: number,
    expectedSshTargetId?: string,
    expectedExecutionHostId?: string,
    now: Date = new Date()
  ): Promise<FileTrashResult> {
    const target = await resolveFileExplorerPath(this.host, worktreeSelector, relativePath)
    assertRuntimeFileMutationExpectation(
      target.executionHostId,
      expectedExecutionHostId,
      expectedSshTargetId,
      expectedSshConnectionGeneration
    )
    const root = target.worktree.path
    const relative = normalizeRuntimeRelativePath(relativePath, root)
    if (relative === '' || isProjectTrashPath(relative)) {
      throw new Error('files_trash_not_allowed')
    }
    const provider = requireRuntimeFileProvider(target, this.host)
    const trashedRelativePath = `${PROJECT_TRASH_DIR}/${this.nextStamp(now)}/${relative}`
    const destination = joinWorktreeRelativePath(root, trashedRelativePath)
    // Why: no-clobber rename, so a stamp that somehow repeats fails instead of overwriting a trashed item.
    await this.makeFolders(provider, root, dirname(trashedRelativePath))
    await provider.renameNoClobber(target.path, destination)
    void purgeProjectTrash(joinWorktreeRelativePath(root, PROJECT_TRASH_DIR), now)
    return { trashedRelativePath }
  }

  private async makeFolders(
    provider: ReturnType<typeof requireRuntimeFileProvider>,
    root: string,
    relativeFolder: string
  ): Promise<void> {
    // Why: createDir refuses an existing folder and makes one level, so walk down and keep the ones that exist.
    let current = ''
    for (const part of relativeFolder.split('/')) {
      current = current ? `${current}/${part}` : part
      try {
        await provider.createDirNoClobber(joinWorktreeRelativePath(root, current))
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
          throw error
        }
      }
    }
  }
}

/** Removes the trash folders older than a week; quiet on any failure, since it only tidies. */
export async function purgeProjectTrash(trashRoot: string, now: Date): Promise<number> {
  let names: string[]
  try {
    names = await readdir(trashRoot)
  } catch {
    return 0
  }
  let purged = 0
  for (const name of names) {
    const stamped = parseProjectTrashStamp(name)
    if (stamped && now.getTime() - stamped.getTime() > PROJECT_TRASH_KEEP_MS) {
      await rm(join(trashRoot, name), { recursive: true, force: true }).then(
        () => {
          purged += 1
        },
        () => undefined
      )
    }
  }
  return purged
}
