import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Toaster as Sonner, type ToasterProps } from 'sonner'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'

const TOAST_BOTTOM_OFFSET =
  'var(--aster-toast-bottom-offset, calc(2.5rem + env(safe-area-inset-bottom, 0px)))'

const Toaster = ({ toastOptions, ...props }: ToasterProps) => {
  const theme = useAppStore((s) => s.settings?.theme) || 'system'
  const { i18n } = useTranslation()
  // Why: Korean breaks lines at spaces, as Latin does; the browser's default also breaks between
  // syllables, which splits a word in two ("있/어서") when a toast wraps.
  const keepWords = /^ko(-|$)/i.test(i18n?.language ?? '')

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      position="bottom-right"
      // Why: Orca has persistent bottom chrome, so bottom-right toasts need
      // breathing room above the status bar instead of sitting on its edge.
      // mobileOffset keeps that clearance below Sonner's 600px breakpoint
      // (narrow/resized windows and the web client), which otherwise reverts
      // to Sonner's default 16px and lets toasts crowd the status bar again.
      // The hub raises the variable so a toast stays above its composer.
      offset={{ bottom: TOAST_BOTTOM_OFFSET }}
      mobileOffset={{ bottom: TOAST_BOTTOM_OFFSET }}
      className="toaster group"
      // Why merged: the app's own call sites pass toastOptions too, and spreading props last would
      // replace this whole object.
      toastOptions={{
        ...toastOptions,
        classNames: {
          ...toastOptions?.classNames,
          content: cn(toastOptions?.classNames?.content, keepWords && 'break-keep') || undefined
        }
      }}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
          '--width': 'min(26rem, calc(100vw - 2rem))'
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
