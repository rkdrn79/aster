import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

/**
 * A `<video controls>` for a media URL. The stream is dropped when the element unmounts, so a
 * closed chat row or preview stops reading from its host.
 */
export function InlineVideo({
  src,
  label,
  className,
  visible = true,
  onError
}: {
  src: string
  label: string
  className?: string
  /** False while the chat tab is hidden: playback pauses rather than playing unseen. */
  visible?: boolean
  onError?: () => void
}): React.JSX.Element {
  const videoRef = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const video = videoRef.current
    // Strict Mode replays cleanup while retaining the DOM element.
    if (video) {
      video.src = src
    }
    return () => {
      if (video) {
        video.pause()
        video.removeAttribute('src')
        video.load()
      }
    }
  }, [src])
  useEffect(() => {
    if (!visible) {
      videoRef.current?.pause()
    }
  }, [visible])
  return (
    <video
      ref={videoRef}
      controls
      playsInline
      preload="metadata"
      aria-label={label}
      className={cn(
        'max-h-96 max-w-full rounded-lg bg-muted/40 outline outline-1 outline-border/70',
        className
      )}
      onError={onError}
    />
  )
}
