import { Copy, FileSymlink, FolderOpen } from 'lucide-react'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { translate } from '@/i18n/i18n'
import { getRevealInFileManagerLabel, revealInFileManager } from '@/lib/reveal-in-file-manager'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import { plotFilePaths } from '../../../../research-harness/research-figures-plot-files.mjs'
import { plotIncludeLine } from './research-plot-files'
import { projectAbsolutePath, type ProjectFileOwner } from './research-project-files'
import { copyTextWithToast } from './research-save-to-computer'

/**
 * A plot row's own right-click actions, the ones a drawn figure's menu has: its LaTeX line, its
 * file path and Reveal in Finder (only for a project on this Mac).
 */
export function PlotMenuItems({
  owner,
  folder,
  slug
}: {
  owner: ProjectFileOwner
  folder: string
  slug: string
}): React.JSX.Element {
  const script = projectAbsolutePath(owner, plotFilePaths(folder, slug).script)
  return (
    <>
      <ContextMenuItem
        onSelect={() =>
          void copyTextWithToast(
            plotIncludeLine(slug),
            translate('research.figures.actions.includeLine', 'LaTeX line')
          )
        }
      >
        <Copy aria-hidden />{' '}
        {translate('research.figures.item.copyInclude', 'Copy \\includegraphics')}
      </ContextMenuItem>
      <ContextMenuItem
        onSelect={() =>
          void copyTextWithToast(
            script,
            translate('research.figures.actions.filePath', 'file path')
          )
        }
      >
        <FileSymlink aria-hidden /> {translate('research.figures.item.copyPath', 'Copy file path')}
      </ContextMenuItem>
      {owner.hostId === LOCAL_EXECUTION_HOST_ID ? (
        <ContextMenuItem onSelect={() => void revealInFileManager(script, LOCAL_EXECUTION_HOST_ID)}>
          <FolderOpen aria-hidden /> {getRevealInFileManagerLabel()}
        </ContextMenuItem>
      ) : null}
    </>
  )
}
