import { Copy, Eye, FileCode2, Globe, RefreshCw } from 'lucide-react'
import {
  openDocPreviewExternally,
  type DocPreviewDocument
} from '@/components/browser-pane/workspace-doc/doc-preview-document-actions'
import { translate } from '@/i18n/i18n'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/worktree-runtime-owner'
import { useAppStore } from '@/store'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { ResearchPanelMenuItem } from './research-panel-host'
import { setResearchHtmlView, type ResearchHtmlView } from './research-html-view'

type HtmlPanelFile = Pick<
  OpenFile,
  'worktreeId' | 'filePath' | 'relativePath' | 'externalSshTargetId'
>

/** The document the preview actions name, resolved against the owner it has now. */
export function researchHtmlDocument(file: HtmlPanelFile): DocPreviewDocument {
  return {
    filePath: file.filePath,
    relativePath: file.relativePath,
    worktreeId: file.worktreeId,
    runtimeEnvironmentId: runtimeEnvironmentIdOrLocalUnlessTwin(
      useAppStore.getState(),
      file.worktreeId
    ),
    externalSshTargetId: file.externalSshTargetId ?? null
  }
}

/**
 * What an HTML file's Editor panel lists in its tab's "⋯" and right-click menus: the switch
 * between the rendered page and its source first, then the system browser, a reload while it is
 * rendered, and the path. Nothing here takes a row of the panel's own.
 */
export function researchHtmlMenuItems(
  view: ResearchHtmlView,
  file: HtmlPanelFile,
  actions: { reload?: () => void; openInBrowser?: () => void } = {}
): ResearchPanelMenuItem[] {
  const items: ResearchPanelMenuItem[] = [
    view === 'preview'
      ? {
          id: 'html-view-source',
          label: translate('research.panels.html.viewSource', 'View source'),
          icon: FileCode2,
          onSelect: () => setResearchHtmlView(file, 'source')
        }
      : {
          id: 'html-preview',
          label: translate('research.panels.html.preview', 'Preview'),
          icon: Eye,
          onSelect: () => setResearchHtmlView(file, 'preview')
        },
    {
      id: 'html-open-in-browser',
      label: translate('research.panels.html.openInBrowser', 'Open in browser'),
      icon: Globe,
      onSelect:
        actions.openInBrowser ?? (() => openDocPreviewExternally(researchHtmlDocument(file)))
    }
  ]
  if (actions.reload) {
    items.push({
      id: 'html-reload',
      label: translate('research.panels.html.reload', 'Reload'),
      icon: RefreshCw,
      onSelect: actions.reload
    })
  }
  items.push({
    id: 'html-copy-path',
    label: translate('research.panels.html.copyPath', 'Copy path'),
    icon: Copy,
    onSelect: () => void window.api.ui.writeClipboardText(file.filePath)
  })
  return items
}
