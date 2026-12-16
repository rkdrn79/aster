import { useEffect, useState } from 'react'
import { FileCode } from 'lucide-react'
import EditorPanel from '@/components/editor/EditorPanel'
import { detectLanguage } from '@/lib/language-detect'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { basename, joinPath } from '@/lib/path'
import {
  useResearchPanelHost,
  usePublishResearchPanelContext,
  usePublishResearchPanelSubject
} from './research-panel-host'
import { ResearchPanelToolbar } from './ResearchPanelToolbar'
import { retargetResearchPanel } from './research-panel-dock-store'

/** A path a panel link named, relative to the workspace or absolute inside it. */
function workspaceFile(
  target: string,
  workspacePath: string
): { filePath: string; relativePath: string } | null {
  const trimmed = target.replace(/^\.\//, '')
  if (trimmed.startsWith(workspacePath)) {
    return { filePath: trimmed, relativePath: trimmed.slice(workspacePath.length + 1) }
  }
  if (trimmed.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.includes('..')) {
    return null
  }
  return { filePath: joinPath(workspacePath, trimmed), relativePath: trimmed }
}

/**
 * A file or diff beside the chat, in the same editor the Code layout uses: edits, saves (⌘S) and
 * diffs behave the same, and the Code layout shows the same buffer.
 */
export function ResearchEditorPanel(): React.JSX.Element {
  const host = useResearchPanelHost()
  const target = host?.target ?? null
  const file = useAppStore((state) => state.openFiles.find((entry) => entry.id === target) ?? null)
  const workspaceId = useAppStore((state) => state.activeWorktreeId)
  const workspacePath = useAppStore((state) =>
    workspaceId ? (state.getKnownWorktreeById(workspaceId)?.path ?? null) : null
  )
  const viewStateId = useAppStore((state) =>
    file
      ? state.unifiedTabsByWorktree[file.worktreeId]?.find(
          (tab) => tab.contentType !== 'terminal' && tab.entityId === file.id
        )?.id
      : undefined
  )
  // Why state: the editor portals its view toggle and menu into this node once it exists.
  const [tools, setTools] = useState<HTMLSpanElement | null>(null)
  const label = file ? file.relativePath || basename(file.filePath) : null
  usePublishResearchPanelSubject(
    file ? `${file.mode === 'diff' ? 'diff of ' : ''}file "${label}"` : null
  )
  usePublishResearchPanelContext(label)

  const panelId = host?.panelId ?? null
  useEffect(() => {
    // Why: an agent's link names a path; open it once and point the panel at the open file.
    if (file || !target || !panelId || !workspaceId || !workspacePath) {
      return
    }
    const named = workspaceFile(target, workspacePath)
    if (!named) {
      return
    }
    const fileId = useAppStore.getState().openFile(
      {
        ...named,
        worktreeId: workspaceId,
        language: detectLanguage(named.filePath),
        mode: 'edit'
      },
      { preview: false, focusEditor: false, selection: 'none' }
    )
    retargetResearchPanel(panelId, fileId)
  }, [file, panelId, target, workspaceId, workspacePath])

  if (!file) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center">
        <FileCode aria-hidden className="size-4 text-muted-foreground" />
        <p className="max-w-xs text-sm text-muted-foreground">
          {translate(
            'research.panels.editor.closed',
            'This file is closed. Open it again from Files.'
          )}
        </p>
      </div>
    )
  }
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      {host?.visible ? (
        <ResearchPanelToolbar order={0}>
          <span ref={setTools} className="flex items-center" />
        </ResearchPanelToolbar>
      ) : null}
      <EditorPanel
        activeFileId={file.id}
        activeViewStateId={viewStateId ?? file.id}
        isVisible={host?.visible ?? true}
        isCmdSaveOwner={host?.visible ?? true}
        inlineHeader
        headerSlot={tools}
      />
    </section>
  )
}
