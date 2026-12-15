import * as Dialog from 'radix-ui/dialog'
import { handleImeOverlayEscape } from '@/lib/ime-overlay-escape'
import { cn } from '@/lib/utils'

// A bottom sheet for the phone's decisions. It is the shared Sheet's bottom edge, rebuilt on the
// dialog primitive so its top corners can round (the Sheet owns its shape) and its footer can
// clear the home indicator. Same scrim, same surface, same slide and the same two durations.

export function PhoneBottomSheet({
  open,
  onOpenChange,
  className,
  children,
  ...rest
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  className?: string
  children: React.ReactNode
} & Partial<Record<`data-${string}`, string>>): React.JSX.Element {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim backdrop-blur-[2px] motion-fade" />
        <Dialog.Content
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-2xl border-t border-border pb-[env(safe-area-inset-bottom)] outline-none surface-modal ease-out-quint data-[state=closed]:animate-out data-[state=closed]:duration-(--duration-fast) data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:duration-(--duration-slow) data-[state=open]:slide-in-from-bottom',
            className
          )}
          onEscapeKeyDown={(event) => handleImeOverlayEscape(event, undefined)}
          {...rest}
        >
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** The sheet's title: 17 px, weight 500, up to three lines. */
export function PhoneSheetTitle({
  children,
  className
}: {
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <Dialog.Title asChild>
      <h2
        className={cn(
          'line-clamp-3 text-[17px] leading-snug font-medium text-foreground',
          className
        )}
      >
        {children}
      </h2>
    </Dialog.Title>
  )
}

/** The sheet's quiet line under the title; screen readers read it as the description. */
export function PhoneSheetDescription({
  children,
  className
}: {
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <Dialog.Description asChild>
      <p className={cn('text-[13px] leading-snug text-muted-foreground', className)}>{children}</p>
    </Dialog.Description>
  )
}
