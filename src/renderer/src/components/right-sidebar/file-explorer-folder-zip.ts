import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import {
  archiveSkippedAnything,
  parseFolderArchiveRefusal,
  type FolderArchiveRefusal,
  type FolderArchiveSkipped
} from '../../../../shared/folder-archive'
import { getRevealInFileManagerLabel, revealInFileManager } from '@/lib/reveal-in-file-manager'
import {
  downloadFolderZip,
  type FolderZipOutcome,
  type FolderZipProgress
} from '@/runtime/runtime-folder-archive-client'
import type { RuntimeFileOperationArgs } from '@/runtime/runtime-file-client-types'
import { formatBytes } from '../status-bar/workspace-space-format'

const NAMES_SHOWN = 3

/** One toast carries a zip from "Zipping…" to "Saved", so a second zip replaces it, not stacks. */
const toastIdFor = (folderPath: string): string => `file-explorer-zip:${folderPath}`

export function folderArchiveRefusalText(refusal: FolderArchiveRefusal, name: string): string {
  switch (refusal.kind) {
    case 'too-large':
      return translate(
        refusal.atLeast
          ? 'research.panels.files.zip.tooLargeAtLeast'
          : 'research.panels.files.zip.tooLarge',
        refusal.atLeast
          ? "'{{name}}' is over {{max}}, more than one zip holds. Zip a smaller folder."
          : "'{{name}}' is {{size}}, more than one zip holds ({{max}}). Zip a smaller folder.",
        { name, size: formatBytes(refusal.totalBytes), max: formatBytes(refusal.maxBytes) }
      )
    case 'too-many-files':
      return translate(
        'research.panels.files.zip.tooMany',
        "'{{name}}' has more than {{max}} files, more than one zip holds. Zip a smaller folder.",
        { name, max: refusal.maxEntries.toLocaleString() }
      )
    case 'busy':
      return translate(
        'research.panels.files.zip.busy',
        'The server is zipping other folders. Try again in a moment.'
      )
    case 'expired':
      return translate(
        'research.panels.files.zip.expired',
        'The server stopped sending the zip. Try again.'
      )
    case 'not-a-folder':
      return translate('research.panels.files.zip.notAFolder', "'{{name}}' is not a folder.", {
        name
      })
  }
}

export function folderZipFailureText(error: unknown, name: string): string {
  const message = error instanceof Error ? error.message : String(error)
  const refusal = parseFolderArchiveRefusal(message)
  return refusal ? folderArchiveRefusalText(refusal, name) : message
}

/** What a finished zip left out, in a line a person can act on; null when nothing was. */
export function folderZipLeftOutText(skipped: FolderArchiveSkipped): string | null {
  if (!archiveSkippedAnything(skipped)) {
    return null
  }
  const parts: string[] = []
  if (skipped.folderCount > 0) {
    const shown = skipped.folders.slice(0, NAMES_SHOWN).join(', ')
    const more = skipped.folderCount - Math.min(skipped.folders.length, NAMES_SHOWN)
    parts.push(
      more > 0
        ? translate(
            'research.panels.files.zip.leftOutFoldersMore',
            '{{names}} and {{count}} more',
            {
              names: shown,
              count: more
            }
          )
        : shown
    )
  }
  if (skipped.links > 0) {
    parts.push(
      translate('research.panels.files.zip.leftOutLinks', '{{count}} links that leave the folder', {
        count: skipped.links,
        defaultValue_one: '{{count}} link that leaves the folder'
      })
    )
  }
  const unread = skipped.unreadable + skipped.special
  if (unread > 0) {
    parts.push(
      translate('research.panels.files.zip.leftOutUnread', '{{count}} files it could not read', {
        count: unread,
        defaultValue_one: '{{count}} file it could not read'
      })
    )
  }
  return translate('research.panels.files.zip.leftOut', 'Left out: {{what}}', {
    what: parts.join('; ')
  })
}

function progressText(name: string, progress: FolderZipProgress): string {
  if (progress.fraction === null) {
    return translate('research.panels.files.zip.preparing', "Zipping '{{name}}'…", { name })
  }
  return translate('research.panels.files.zip.progress', "Zipping '{{name}}'… {{percent}}%", {
    name,
    percent: Math.floor(progress.fraction * 100)
  })
}

/**
 * Zips a folder to a place the person picks, with a toast that shows progress and Cancel and ends
 * at "Saved to …" with Reveal. Anything left out is named, with a way to run it again with it in.
 */
export async function downloadFolderAsZip(args: {
  context: RuntimeFileOperationArgs
  folderPath: string
  folderName: string
  includeHeavy?: boolean
}): Promise<void> {
  const { context, folderPath, folderName } = args
  const toastId = toastIdFor(folderPath)
  const controller = new AbortController()
  const cancel = {
    label: translate('research.panels.files.zip.cancel', 'Cancel'),
    onClick: () => controller.abort()
  }
  const show = (progress: FolderZipProgress): void => {
    toast.loading(progressText(folderName, progress), {
      id: toastId,
      duration: Infinity,
      action: cancel
    })
  }
  try {
    const outcome: FolderZipOutcome = await downloadFolderZip({
      context,
      folderPath,
      folderName,
      includeHeavy: args.includeHeavy === true,
      signal: controller.signal,
      onProgress: show
    })
    if (outcome.canceled) {
      toast.dismiss(toastId)
      return
    }
    const leftOut = folderZipLeftOutText(outcome.skipped)
    const destination = outcome.destinationPath
    toast.success(
      translate('research.panels.files.zip.saved', 'Saved to {{path}}', { path: destination }),
      {
        id: toastId,
        duration: leftOut ? 12_000 : 6000,
        ...(leftOut ? { description: leftOut } : {}),
        action: {
          label: getRevealInFileManagerLabel(),
          onClick: () => void revealInFileManager(destination, LOCAL_EXECUTION_HOST_ID)
        },
        ...(outcome.skipped.folderCount > 0 && !outcome.includeHeavy
          ? {
              cancel: {
                label: translate('research.panels.files.zip.includeThem', 'Include them'),
                onClick: () => void downloadFolderAsZip({ ...args, includeHeavy: true })
              }
            }
          : {})
      }
    )
  } catch (error) {
    if (controller.signal.aborted) {
      toast.dismiss(toastId)
      return
    }
    toast.error(
      translate('research.panels.files.zip.failed', "Couldn't zip '{{name}}'", {
        name: folderName
      }),
      { id: toastId, duration: 10_000, description: folderZipFailureText(error, folderName) }
    )
  }
}
