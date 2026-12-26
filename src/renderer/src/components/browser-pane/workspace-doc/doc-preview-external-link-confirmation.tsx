import { useEffect } from 'react'
import { toast } from 'sonner'
import {
  useConfirmationDialog,
  type ConfirmationDialogContextValue
} from '@/components/confirmation-dialog-context'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'

function displayHost(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/**
 * A layout that hosts previews outside the Code layout opens their links its own way: the research
 * hub hands them to the system browser. True when it took the link.
 */
type DocPreviewExternalLinkOpener = (url: string) => boolean

/** A plain web address: the one kind of link the hub opens without asking first. */
function isPlainWebUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

let externalLinkOpener: DocPreviewExternalLinkOpener | null = null

export function setDocPreviewExternalLinkOpener(opener: DocPreviewExternalLinkOpener | null): void {
  externalLinkOpener = opener
}

async function openConfirmedExternalLink(url: string): Promise<void> {
  if (externalLinkOpener?.(url)) {
    return
  }
  try {
    const opened = await useAppStore.getState().openBrowserProfileTabInActiveWorkspace(url, null)
    if (opened) {
      return
    }
  } catch {
    // The same reader-facing result covers refusal and rejection.
  }
  toast.error(
    translate(
      'auto.hooks.ipc.events.browserStateIpcBridge.docPreviewLinkFailed',
      'Could not open this link in Aster browser.'
    )
  )
}

export function subscribeDocPreviewExternalLinkConfirmation(
  confirm: ConfirmationDialogContextValue
): () => void {
  if (typeof window.api.docPreview?.onExternalLink !== 'function') {
    return () => {}
  }
  let active = true
  const unsubscribe = window.api.docPreview.onExternalLink(({ url }) => {
    // Why no question for these: in the hub a web link goes to the system browser, which is what
    // the reader pressed it for. Any other scheme, or the Code layout's in-app tab, asks first.
    if (isPlainWebUrl(url) && externalLinkOpener?.(url)) {
      return
    }
    void confirm({
      title: translate(
        'auto.components.browserPane.workspaceDoc.externalLinkTitle',
        'Open link to {{host}}?',
        { host: displayHost(url) }
      ),
      description: url,
      descriptionClassName: 'break-all font-mono text-xs',
      confirmLabel: translate(
        'auto.components.browserPane.workspaceDoc.externalLinkConfirm',
        'Open link'
      ),
      cancelLabel: translate(
        'auto.components.browserPane.workspaceDoc.externalLinkCancel',
        'Cancel'
      )
    }).then((confirmed) => {
      if (active && confirmed) {
        void openConfirmedExternalLink(url)
      }
    })
  })
  return () => {
    active = false
    unsubscribe()
  }
}

export function DocPreviewExternalLinkConfirmation(): null {
  const confirm = useConfirmationDialog()
  useEffect(() => subscribeDocPreviewExternalLinkConfirmation(confirm), [confirm])
  return null
}
