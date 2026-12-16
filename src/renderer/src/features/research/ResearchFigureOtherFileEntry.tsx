import { useEffect, useState } from 'react'
import { FileText } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { FigureListing } from '../../../../research-harness/research-figures-locations.mjs'
import { FigureFileSizeTile } from './ResearchFigureFileSizeTile'
import { FigureThumbnailImage } from './ResearchFigureListItem'
import { largeFileBytes, limitThumbnailRead } from './research-figure-thumbnail-reads'
import type { ProjectFileOwner } from './research-project-files'
import { projectImageSrc } from './research-project-images'
import { useNearViewport } from './research-media-url'
import { FileDownloadContextMenu } from './ResearchFigureDownloadMenu'
import { useDragOut } from './research-drag-out'

const thumbnails = new Map<string, string | null>()

/** A read-only image's preview, read once it nears the viewport; cached per file version. */
function FileThumbnail({
  owner,
  path,
  signature
}: {
  owner: ProjectFileOwner
  path: string | null
  signature: string
}): React.JSX.Element {
  const key = path ? `${path}|${signature}` : ''
  const [thumbnailRef, near] = useNearViewport()
  // Why: a multi-megabyte export would cost seconds on a slow link for a 64 px picture.
  const largeBytes = largeFileBytes(signature)
  const tooLarge = largeBytes !== null
  const [loaded, setLoaded] = useState<{ key: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!path || !near || tooLarge || thumbnails.has(key)) {
      return
    }
    let live = true
    void limitThumbnailRead(() => projectImageSrc(owner, path, signature))
      .catch(() => null)
      .then((url) => {
        thumbnails.set(key, url)
        if (live) {
          setLoaded({ key, url })
        }
      })
    return () => {
      live = false
    }
  }, [owner, path, key, signature, near, tooLarge])
  if (largeBytes !== null) {
    return <FigureFileSizeTile bytes={largeBytes} className="h-16 w-full" />
  }
  const url = thumbnails.get(key) ?? (loaded?.key === key ? loaded.url : null)
  return <FigureThumbnailImage url={url} className="h-16 w-full" thumbnailRef={thumbnailRef} />
}

/** A figure file Aster did not draw: its thumbnail, a menu to download it, and a drag out. */
export function OtherFileEntry({
  owner,
  entry,
  signature,
  active,
  onSelect
}: {
  owner: ProjectFileOwner
  entry: FigureListing['others'][number]
  signature: string | undefined
  active: boolean
  onSelect: () => void
}): React.JSX.Element {
  const path = `${entry.folder}/${entry.name}`
  const dragOut = useDragOut(owner, `${path}|${signature ?? ''}`, () =>
    Promise.resolve({ path, name: entry.name })
  )
  return (
    <FileDownloadContextMenu
      owner={owner}
      path={path}
      name={entry.name}
      {...(signature === undefined ? {} : { signature })}
    >
      <button
        type="button"
        aria-current={active ? 'true' : undefined}
        aria-label={translate('research.figures.list.openFile', 'Open {{name}}', {
          name: entry.name
        })}
        data-figure-row=""
        className={cn(
          'flex flex-col gap-2 rounded-lg p-2 text-left text-xs outline-none transition-colors duration-(--duration-fast) hover:bg-accent/70 focus-visible:ring-[3px] focus-visible:ring-ring/40',
          active && 'bg-accent hover:bg-accent'
        )}
        onClick={onSelect}
        {...dragOut}
      >
        {entry.kind === 'pdf' ? (
          <span className="flex h-16 w-full items-center justify-center rounded-lg border border-border">
            <FileText className="size-5 text-muted-foreground" aria-hidden />
          </span>
        ) : (
          <FileThumbnail owner={owner} path={path} signature={signature ?? ''} />
        )}
        <span className="truncate" title={entry.name}>
          {entry.name}
        </span>
      </button>
    </FileDownloadContextMenu>
  )
}
