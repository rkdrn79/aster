/**
 * Lets a layout that renders files somewhere other than a browser tab take a "show it rendered"
 * request first: the research hub shows an HTML file in its Editor panel. True when it did; the
 * Code layout's browser tab opens it otherwise.
 */
export type WorkspaceFileBrowserPreviewRouter = (target: {
  filePath: string
  worktreeId: string
}) => boolean

let browserPreviewRouter: WorkspaceFileBrowserPreviewRouter | null = null

export function setWorkspaceFileBrowserPreviewRouter(
  router: WorkspaceFileBrowserPreviewRouter | null
): void {
  browserPreviewRouter = router
}

export function routeWorkspaceFileBrowserPreview(target: {
  filePath: string
  worktreeId: string
}): boolean {
  return browserPreviewRouter?.(target) === true
}
