import { FileImage } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatBytes } from './research-token-usage-format'

/** An image too large to read for a list thumbnail: its file type and size in place of it. */
export function FigureFileSizeTile({
  bytes,
  className,
  thumbnailRef
}: {
  bytes: number
  className?: string
  /** Watches the tile's place, as a thumbnail's would be. */
  thumbnailRef?: (element: Element | null) => void
}): React.JSX.Element {
  return (
    <span
      ref={thumbnailRef}
      className={cn(
        'flex flex-col items-center justify-center gap-1 rounded-lg border border-border transition-[border-color,box-shadow] duration-(--duration-fast)',
        className
      )}
    >
      <FileImage className="size-5 text-muted-foreground" aria-hidden />
      <span className="font-mono text-2xs text-muted-foreground tabular-nums">
        {formatBytes(bytes)}
      </span>
    </span>
  )
}
