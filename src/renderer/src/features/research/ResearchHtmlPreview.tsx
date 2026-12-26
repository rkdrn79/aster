import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'
import { HtmlDocPreview } from '@/components/browser-pane/workspace-doc/HtmlDocPreview'
import type { HtmlDocPreviewChromeControls } from '@/components/browser-pane/workspace-doc/html-doc-preview-props'
import { translate } from '@/i18n/i18n'
import { createBrowserUuid } from '@/lib/browser-uuid'
import { releaseDocPreviewGrant } from '@/lib/doc-preview-grants'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/worktree-runtime-owner'
import { useAppStore } from '@/store'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { toRuntimeExecutionHostId } from '../../../../shared/execution-host'
import { useResearchPanelMenuItems } from './research-panel-host'
import { researchHtmlMenuItems } from './research-html-menu'
import { setResearchHtmlView } from './research-html-view'
import { useResearchHtmlLiveReload } from './use-research-html-live-reload'
import { useResearchHostOutage } from './use-research-host-outage'

/**
 * Why a per-window token in the id: main keeps preview guests in one map for every window, and a
 * project window can show the same panel, with the same panel id, as the main window.
 */
const WINDOW_TOKEN = createBrowserUuid().slice(0, 8)
let previewSequence = 0

const liveLeases = new Map<string, number>()

/**
 * Holds the preview's grant while it is on screen and gives it back once it is gone. Why a tick
 * before the release: StrictMode unmounts and mounts again at once, and that is the same preview.
 */
function useDocPreviewGrantLease(previewId: string): void {
  useEffect(() => {
    liveLeases.set(previewId, (liveLeases.get(previewId) ?? 0) + 1)
    return () => {
      const left = (liveLeases.get(previewId) ?? 1) - 1
      if (left > 0) {
        liveLeases.set(previewId, left)
        return
      }
      liveLeases.delete(previewId)
      setTimeout(() => {
        if (!liveLeases.has(previewId)) {
          releaseDocPreviewGrant(previewId)
        }
      }, 0)
    }
  }, [previewId])
}

type PreviewFile = Pick<
  OpenFile,
  'id' | 'worktreeId' | 'filePath' | 'relativePath' | 'externalSshTargetId'
>

/** The preview's actions in its tab menus, and the watch that reloads it as the files change. */
function PreviewChrome({
  controls,
  file,
  visible,
  worktreePath,
  runtimeEnvironmentId
}: {
  controls: HtmlDocPreviewChromeControls
  file: PreviewFile
  visible: boolean
  worktreePath: string | null
  runtimeEnvironmentId: string | null
}): null {
  useResearchPanelMenuItems(
    researchHtmlMenuItems('preview', file, {
      reload: controls.reload,
      openInBrowser: controls.openExternally
    })
  )
  useResearchHtmlLiveReload({
    enabled: true,
    visible,
    worktreePath,
    runtimeEnvironmentId,
    filePath: file.filePath,
    reload: controls.reload
  })
  return null
}

function OfflinePreview({ file }: { file: PreviewFile }): React.JSX.Element {
  useResearchPanelMenuItems(researchHtmlMenuItems('preview', file))
  return (
    <div
      role="status"
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center"
    >
      <WifiOff aria-hidden className="size-4 text-muted-foreground" />
      <p className="max-w-xs text-sm text-muted-foreground">
        {translate('research.panels.html.offline', 'The server is not connected')}
      </p>
    </div>
  )
}

/**
 * An HTML file rendered in its Editor panel: the Code layout's document preview (sandboxed guest,
 * its CSP, assets read through a grant from the file's own host) without its browser toolbar. Its
 * actions live in the dock tab's menus, and it reloads as the document or its assets change.
 */
export function ResearchHtmlPreview({
  file,
  visible
}: {
  file: PreviewFile
  visible: boolean
}): React.JSX.Element {
  const [previewId] = useState(() => {
    previewSequence += 1
    return `research-html-${WINDOW_TOKEN}-${previewSequence}`
  })
  useDocPreviewGrantLease(previewId)
  const worktreePath = useAppStore(
    (state) => state.getKnownWorktreeById(file.worktreeId)?.path ?? null
  )
  const runtimeEnvironmentId = useAppStore((state) =>
    runtimeEnvironmentIdOrLocalUnlessTwin(state, file.worktreeId)
  )
  const outage = useResearchHostOutage(
    runtimeEnvironmentId ? toRuntimeExecutionHostId(runtimeEnvironmentId) : null
  )
  const offline = outage !== null
  useEffect(() => {
    // Why: a grant is pinned to the connection it was minted on; the reconnect mints afresh.
    if (offline) {
      releaseDocPreviewGrant(previewId)
    }
  }, [offline, previewId])

  if (offline) {
    return <OfflinePreview file={file} />
  }
  return (
    <HtmlDocPreview
      previewId={previewId}
      filePath={file.filePath}
      relativePath={file.relativePath}
      worktreeId={file.worktreeId}
      runtimeEnvironmentId={runtimeEnvironmentId}
      isActive={visible}
      // Why never: the chat beside it keeps the keyboard; a click into the page takes it.
      holdsGuestFocus={false}
      allowLocal
      // Why the panel's own source view: it is the editor this panel already is, one switch away.
      openSource={() => setResearchHtmlView(file, 'source')}
      renderChrome={(controls) => (
        <PreviewChrome
          controls={controls}
          file={file}
          visible={visible}
          worktreePath={worktreePath}
          runtimeEnvironmentId={runtimeEnvironmentId}
        />
      )}
    />
  )
}
