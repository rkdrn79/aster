import { create } from 'zustand'
import { buildDocPreviewGrantRequest } from '@/lib/doc-preview-grants'
import { runtimeEnvironmentIdUnlessTwin } from '@/lib/resolve-owner'
import type { AppState } from '@/store/types'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { FILE_DOC_PREVIEW_RUNTIME_CAPABILITY } from '../../../../shared/files-runtime-capabilities'
import { isHtmlFilePath } from '../../../../shared/html-file-url'

/**
 * How an Editor panel shows an HTML file: rendered (the default), or as source in the editor. The
 * person's choice holds per file for this window's session; nothing is persisted.
 */
export type ResearchHtmlView = 'preview' | 'source'

type HtmlFile = Pick<OpenFile, 'worktreeId' | 'filePath'>

const useResearchHtmlViews = create<{ views: Readonly<Record<string, ResearchHtmlView>> }>(() => ({
  views: {}
}))

function fileKey(file: HtmlFile): string {
  return `${file.worktreeId}\0${file.filePath}`
}

export function researchHtmlView(file: HtmlFile): ResearchHtmlView {
  return useResearchHtmlViews.getState().views[fileKey(file)] ?? 'preview'
}

export function useResearchHtmlView(file: HtmlFile | null): ResearchHtmlView {
  return (
    useResearchHtmlViews((state) => (file ? state.views[fileKey(file)] : undefined)) ?? 'preview'
  )
}

export function setResearchHtmlView(file: HtmlFile, view: ResearchHtmlView): void {
  const key = fileKey(file)
  useResearchHtmlViews.setState((state) =>
    state.views[key] === view ? state : { views: { ...state.views, [key]: view } }
  )
}

/** Only for tests: forget every choice. */
export function resetResearchHtmlViews(): void {
  useResearchHtmlViews.setState({ views: {} })
}

/**
 * Whether an Editor panel can render this file: an HTML file opened for editing (not a diff, not a
 * host's artifact grant) whose owner a preview grant can read. A paired server too old to serve
 * previews keeps the source view, as the Code layout does.
 */
export function researchHtmlPreviewable(
  state: AppState,
  file: Pick<
    OpenFile,
    'worktreeId' | 'filePath' | 'mode' | 'terminalArtifactGrantId' | 'externalSshTargetId'
  >
): boolean {
  if (
    file.mode !== 'edit' ||
    !isHtmlFilePath(file.filePath) ||
    file.terminalArtifactGrantId ||
    file.externalSshTargetId
  ) {
    return false
  }
  const request = buildDocPreviewGrantRequest(state, file.worktreeId, file.filePath, {
    allowLocal: true
  })
  if (!request) {
    return false
  }
  // Why SSH reads source: this process serves no SSH provider, so its preview could only fail.
  if (request.owner.kind !== 'runtime') {
    return request.owner.kind === 'local'
  }
  const environmentId = runtimeEnvironmentIdUnlessTwin(state, file.worktreeId)
  const capabilities = environmentId
    ? state.runtimeStatusByEnvironmentId?.get(environmentId)?.status?.capabilities
    : undefined
  // Why unknown passes: the status arrives after the first render, and a refusal would flash source.
  return !capabilities || capabilities.includes(FILE_DOC_PREVIEW_RUNTIME_CAPABILITY)
}
