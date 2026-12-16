import { useState } from 'react'
import { Share } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { translate } from '@/i18n/i18n'
import { canShareImageFiles, shareHostImage } from './phone-share-image'

/**
 * Share (the phone's share sheet: Save Image, Messages, Files…) for a picture the page holds.
 * Hidden where the browser cannot share files, so it never offers what it cannot do.
 */
export function PhoneShareImageButton({
  src,
  path,
  className
}: {
  src: string
  path: string
  className?: string
}): React.JSX.Element | null {
  const [busy, setBusy] = useState(false)
  const [supported] = useState(canShareImageFiles)
  if (!supported) {
    return null
  }
  const label = translate('web.phoneImage.share', 'Share image')
  return (
    <button
      type="button"
      aria-label={label}
      disabled={busy}
      className={cn(
        // Why size-11: 44px is the smallest touch target.
        'flex size-11 shrink-0 items-center justify-center rounded-md text-foreground active:bg-accent disabled:opacity-50',
        className
      )}
      onClick={() => {
        setBusy(true)
        void shareHostImage(src, path)
          .then((outcome) => {
            if (outcome === 'failed') {
              toast.error(translate('web.phoneImage.shareFailed', "Couldn't share the image"))
            }
          })
          .finally(() => setBusy(false))
      }}
    >
      <Share className="size-5" aria-hidden />
    </button>
  )
}
