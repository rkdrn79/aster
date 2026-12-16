// Get a manuscript file out of the Writing panel: reveal it in Finder, or copy where it is.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { revealInFileManager } from '@/lib/reveal-in-file-manager'
import { LOCAL_EXECUTION_HOST_ID, parseExecutionHostId } from '../../../../shared/execution-host'
import { copyTextWithToast } from './research-save-to-computer'
import { projectAbsolutePath, type ProjectFileOwner } from './research-project-files'

/** The project's files are on this Mac, so Finder can show them. */
export function projectFilesAreOnThisMac(owner: Pick<ProjectFileOwner, 'hostId'>): boolean {
  return owner.hostId === LOCAL_EXECUTION_HOST_ID
}

export function revealProjectFile(owner: ProjectFileOwner, relativePath: string): Promise<void> {
  return revealInFileManager(
    projectAbsolutePath(owner, relativePath),
    parseExecutionHostId(owner.hostId)?.id ?? 'unresolved'
  )
}

/** Opens a file of this Mac's project in the app macOS picks for it (Preview for a PDF). */
export async function openProjectFileExternally(
  owner: ProjectFileOwner,
  relativePath: string
): Promise<void> {
  const opened = await window.api.shell
    .openFilePath(projectAbsolutePath(owner, relativePath), LOCAL_EXECUTION_HOST_ID)
    .catch(() => false)
  if (!opened) {
    toast.error(
      translate('research.writing.file.openFailed', "Couldn't open the file in its default app")
    )
  }
}

/** Copies a project file's full path (where it is on its host) or its path in the project. */
export function copyProjectFilePath(
  owner: ProjectFileOwner,
  relativePath: string,
  kind: 'absolute' | 'relative'
): Promise<boolean> {
  return copyTextWithToast(
    kind === 'absolute' ? projectAbsolutePath(owner, relativePath) : relativePath,
    kind === 'absolute'
      ? translate('research.writing.copy.path', 'path')
      : translate('research.writing.copy.relativePath', 'relative path')
  )
}
