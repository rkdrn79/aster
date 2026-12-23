// What an Editor panel's target names. The editor gives an edit tab of a file a stable id built from
// its workspace, host and path (buildOwnedEditorFileId), so a window that does not have the file
// open yet can open it again from the id; a diff's id names a change, which only its window holds.

export type ResearchEditorFileOfId = { worktreeId: string; runtimeKey: string; filePath: string }

/** The file an edit tab's id names; null for a diff, a path, or anything else. */
export function researchEditorFileOfId(id: string): ResearchEditorFileOfId | null {
  const match = /^editor:([^:]*):([^:]*):(.+)$/.exec(id)
  if (!match) {
    return null
  }
  try {
    const file = {
      worktreeId: decodeURIComponent(match[1]),
      runtimeKey: decodeURIComponent(match[2]),
      filePath: decodeURIComponent(match[3])
    }
    return file.worktreeId && file.filePath ? file : null
  } catch {
    return null
  }
}

/** Whether a target is an open-file id at all (an edit tab's or a diff's), rather than a path. */
export function isResearchEditorTabId(id: string): boolean {
  return /^editor(-diff)?:/.test(id) || id.includes('::diff::')
}
