import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfirmationDialogContextValue } from '@/components/confirmation-dialog-context'

const mocks = vi.hoisted(() => ({
  toastError: vi.fn(),
  openBrowserProfileTabInActiveWorkspace: vi.fn()
}))

vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }))
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      openBrowserProfileTabInActiveWorkspace: mocks.openBrowserProfileTabInActiveWorkspace
    })
  }
}))

import {
  setDocPreviewExternalLinkOpener,
  subscribeDocPreviewExternalLinkConfirmation
} from './doc-preview-external-link-confirmation'

function installSubscription(confirm: ConfirmationDialogContextValue): (url: string) => void {
  let listener: ((payload: { url: string }) => void) | null = null
  vi.stubGlobal('window', {
    api: {
      docPreview: {
        onExternalLink: (callback: (payload: { url: string }) => void): (() => void) => {
          listener = callback
          return () => {}
        }
      }
    }
  })
  subscribeDocPreviewExternalLinkConfirmation(confirm)
  if (!listener) {
    throw new Error('external-link confirmation did not subscribe')
  }
  return (url) => listener?.({ url })
}

beforeEach(() => {
  vi.clearAllMocks()
  setDocPreviewExternalLinkOpener(null)
  mocks.openBrowserProfileTabInActiveWorkspace.mockResolvedValue(true)
})

describe('document preview external-link confirmation', () => {
  it('shows the exact destination and opens only after confirmation', async () => {
    const confirm = vi.fn<ConfirmationDialogContextValue>().mockResolvedValue(true)
    const emit = installSubscription(confirm)

    emit('https://example.com/docs?source=preview')

    await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce())
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Open link to example.com?',
        description: 'https://example.com/docs?source=preview'
      })
    )
    await vi.waitFor(() =>
      expect(mocks.openBrowserProfileTabInActiveWorkspace).toHaveBeenCalledWith(
        'https://example.com/docs?source=preview',
        null
      )
    )
  })

  it('opens nothing when the reader cancels', async () => {
    const confirm = vi.fn<ConfirmationDialogContextValue>().mockResolvedValue(false)
    const emit = installSubscription(confirm)

    emit('https://example.com/docs')

    await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce())
    expect(mocks.openBrowserProfileTabInActiveWorkspace).not.toHaveBeenCalled()
  })

  it('surfaces a confirmed link that the browser refuses', async () => {
    mocks.openBrowserProfileTabInActiveWorkspace.mockResolvedValue(false)
    const emit = installSubscription(
      vi.fn<ConfirmationDialogContextValue>().mockResolvedValue(true)
    )

    emit('https://example.com/docs')

    await vi.waitFor(() => expect(mocks.toastError).toHaveBeenCalledOnce())
  })

  // Why: the research hub has no browser tab to open; its previews' web links go straight to the
  // system browser, which is what the reader pressed them for.
  it('opens a plain web link from a hub preview in the system browser without asking', () => {
    const opener = vi.fn(() => true)
    setDocPreviewExternalLinkOpener(opener)
    const confirm = vi.fn<ConfirmationDialogContextValue>().mockResolvedValue(true)
    const emit = installSubscription(confirm)

    emit('https://example.com/run/7')
    emit('http://localhost:6006/#scalars')

    expect(opener).toHaveBeenNthCalledWith(1, 'https://example.com/run/7')
    expect(opener).toHaveBeenNthCalledWith(2, 'http://localhost:6006/#scalars')
    expect(confirm).not.toHaveBeenCalled()
    expect(mocks.openBrowserProfileTabInActiveWorkspace).not.toHaveBeenCalled()
  })

  it('still asks first for any other scheme, even in the hub', async () => {
    const opener = vi.fn(() => true)
    setDocPreviewExternalLinkOpener(opener)
    const confirm = vi.fn<ConfirmationDialogContextValue>().mockResolvedValue(false)
    const emit = installSubscription(confirm)

    emit('file:///etc/passwd')
    emit('mailto:someone@example.com')
    emit('vscode://file/etc/hosts')

    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(3))
    expect(opener).not.toHaveBeenCalled()
  })

  it('asks as before when no hub is showing the preview', async () => {
    setDocPreviewExternalLinkOpener(() => false)
    const confirm = vi.fn<ConfirmationDialogContextValue>().mockResolvedValue(true)
    const emit = installSubscription(confirm)

    emit('https://example.com/docs')

    await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce())
    await vi.waitFor(() =>
      expect(mocks.openBrowserProfileTabInActiveWorkspace).toHaveBeenCalledWith(
        'https://example.com/docs',
        null
      )
    )
  })
})
