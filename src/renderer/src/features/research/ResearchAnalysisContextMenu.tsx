import { Copy, Download } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { translate } from '@/i18n/i18n'
import { isWebClientLocation } from '@/lib/web-client-location'
import type { ResearchAnalysisItem } from '../../../../shared/research/research-analysis'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { downloadProjectFile, runDownloadWithToast } from './research-figure-download'
import { copyTextWithToast } from './research-save-to-computer'

/** Right-click on a recorded analysis: copy its takeaway or path, save its file to this Mac. */
export function ResearchAnalysisContextMenu({
  experiment,
  item,
  children
}: {
  experiment: ExperimentRecord
  item: ResearchAnalysisItem
  children: React.ReactElement
}): React.JSX.Element {
  const fileName = item.file.split(/[\\/]/).at(-1) ?? item.file
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-52">
        <ContextMenuItem
          onSelect={() =>
            void copyTextWithToast(
              item.summary ? `${item.title}\n${item.summary}` : item.title,
              translate('research.notebook.analysis.whatTakeaway', 'takeaway')
            )
          }
        >
          <Copy aria-hidden />
          {translate('research.notebook.analysis.copyTakeaway', 'Copy takeaway')}
        </ContextMenuItem>
        <ContextMenuItem
          onSelect={() =>
            void copyTextWithToast(
              item.file,
              translate('research.notebook.analysis.whatPath', 'file path')
            )
          }
        >
          <Copy aria-hidden />
          {translate('research.notebook.analysis.copyPath', 'Copy file path')}
        </ContextMenuItem>
        {isWebClientLocation() ? null : (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              onSelect={() =>
                void runDownloadWithToast(() =>
                  downloadProjectFile(
                    {
                      hostId: experiment.hostId,
                      workspaceId: experiment.workspaceId,
                      workspacePath: experiment.workspacePath
                    },
                    item.file,
                    fileName
                  )
                )
              }
            >
              <Download aria-hidden />
              {translate('research.media.saveFile', 'Save file…')}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}
