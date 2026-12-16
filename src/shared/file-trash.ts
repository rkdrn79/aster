// A server project has no Trash on this computer, so a delete there moves the item under the
// project's own `.aster/local/trash/<time>/`, where Undo can put it back; old ones are purged.

export const FILE_TRASH_RUNTIME_CAPABILITY = 'files.trash.v1' as const

export const PROJECT_TRASH_DIR = '.aster/local/trash'
export const PROJECT_TRASH_KEEP_DAYS = 7
export const PROJECT_TRASH_KEEP_MS = PROJECT_TRASH_KEEP_DAYS * 24 * 60 * 60 * 1000

/** `2026-12-16T01-31-05-123Z`: sortable, and safe as a folder name on every system. */
export function projectTrashStamp(at: Date): string {
  return at.toISOString().replace(/[:.]/g, '-')
}

export function parseProjectTrashStamp(name: string): Date | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z(-\d+)?$/.exec(name)
  if (!match) {
    return null
  }
  const at = new Date(`${match[1]}T${match[2]}:${match[3]}:${match[4]}.${match[5]}Z`)
  return Number.isNaN(at.getTime()) ? null : at
}

/** Inside the trash itself, or the folders that hold it: deleting these is not "move to trash". */
export function isProjectTrashPath(relativePath: string): boolean {
  const path = relativePath.replace(/\\/g, '/').replace(/\/+$/, '')
  return (
    path === '.aster' ||
    path === '.aster/local' ||
    path === PROJECT_TRASH_DIR ||
    path.startsWith(`${PROJECT_TRASH_DIR}/`)
  )
}
