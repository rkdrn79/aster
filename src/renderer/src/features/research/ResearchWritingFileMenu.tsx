import { Copy, FileCode2, FolderOpen } from 'lucide-react'
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator
} from '@/components/ui/context-menu'
import { translate } from '@/i18n/i18n'
import { getRevealInFileManagerLabel } from '@/lib/reveal-in-file-manager'
import type { ProjectFileOwner } from './research-project-files'
import {
  copyProjectFilePath,
  projectFilesAreOnThisMac,
  revealProjectFile
} from './research-writing-file-actions'

/** Right-click on a TeX file or folder in the manuscript tree: open it, copy its path, find it in Finder. */
export function ResearchWritingFileMenu({
  owner,
  relativePath,
  isDirectory,
  onOpen
}: {
  owner: ProjectFileOwner
  relativePath: string
  isDirectory: boolean
  onOpen: () => void
}): React.JSX.Element {
  return (
    <ContextMenuContent className="min-w-52">
      {isDirectory ? null : (
        <>
          <ContextMenuItem onSelect={onOpen}>
            <FileCode2 aria-hidden />
            {translate('research.writing.files.open', 'Open in editor')}
          </ContextMenuItem>
          <ContextMenuSeparator />
        </>
      )}
      <ContextMenuItem onSelect={() => void copyProjectFilePath(owner, relativePath, 'absolute')}>
        <Copy aria-hidden />
        {translate('research.writing.files.copyPath', 'Copy path')}
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => void copyProjectFilePath(owner, relativePath, 'relative')}>
        <Copy aria-hidden />
        {translate('research.writing.files.copyRelative', 'Copy relative path')}
      </ContextMenuItem>
      {projectFilesAreOnThisMac(owner) ? (
        <ContextMenuItem onSelect={() => void revealProjectFile(owner, relativePath)}>
          <FolderOpen aria-hidden />
          {getRevealInFileManagerLabel()}
        </ContextMenuItem>
      ) : null}
    </ContextMenuContent>
  )
}
