// @vitest-environment happy-dom
//
// A research report with inline plot data is routinely tens of megabytes. These pin what the
// reader sees while one loads (a quiet count that does not move the spinner), what replaces the
// dead end past the cap ("Open anyway", with the editor as the second way out), and the sentence
// for a server too old to send a large file.
import { act } from 'react'
import type * as WebviewRegistryModule from '../host-guest/webview-registry'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type {
  DocPreviewFailure,
  DocPreviewLoadProgress
} from '../../../../../shared/doc-preview-scheme'

const GRANT_ID = 'a'.repeat(32)
const ENTRY_RELATIVE_PATH = 'doc.html'
const MB = 1024 * 1024

vi.mock('@/lib/doc-preview-grants', () => ({
  buildDocPreviewGrantRequest: () => ({
    owner: { kind: 'local' as const },
    requestBase: '/repo',
    root: '/repo/docs',
    entryRelativePath: ENTRY_RELATIVE_PATH
  }),
  ensureDocPreviewGrant: () =>
    Promise.resolve({
      grantId: GRANT_ID,
      url: `orca-preview://${GRANT_ID}/${ENTRY_RELATIVE_PATH}`
    }),
  releaseDocPreviewGrant: () => undefined
}))

vi.mock('@/components/browser-pane/host-guest/webview-registry', async (importOriginal) => ({
  ...(await importOriginal<typeof WebviewRegistryModule>()),
  moveFocusToRendererBeforeWebviewDetach: () => undefined
}))

const storeState = {
  getKnownWorktreeById: () => ({ path: '/repo' }),
  persistedUIReady: true,
  settings: {},
  keybindings: {},
  browserAnnotationsByPageId: {},
  activeGroupIdByWorktree: {},
  agentSendPopoverTargetMode: null,
  openAgentSendPopoverTargetMode: () => undefined,
  closeAgentSendPopoverTargetMode: () => undefined,
  addBrowserPageAnnotation: () => undefined,
  deleteBrowserPageAnnotation: () => undefined,
  clearBrowserPageAnnotations: () => undefined,
  recordFeatureInteraction: () => undefined,
  recordWorkspaceDocVisit: () => undefined,
  workspaceDocHistory: [],
  openFile: () => 'file-1'
}

vi.mock('@/store', () => ({
  useAppStore: Object.assign(
    (selector?: (state: typeof storeState) => unknown) =>
      selector ? selector(storeState) : storeState,
    { getState: () => storeState }
  )
}))

vi.mock('@/lib/execution-host-display-label', () => ({
  selectWorktreeHostDisplayLabel: () => null
}))

const failureListeners: ((payload: DocPreviewFailure) => void)[] = []
const progressListeners: ((payload: DocPreviewLoadProgress) => void)[] = []
const openOversize = vi.fn((_grantId: string) => Promise.resolve(true))

function subscribe<T>(listeners: ((payload: T) => void)[]) {
  return (callback: (payload: T) => void) => {
    listeners.push(callback)
    return () => listeners.splice(listeners.indexOf(callback), 1)
  }
}

function emit<T>(listeners: ((payload: T) => void)[], payload: T): void {
  for (const listener of listeners.slice()) {
    listener(payload)
  }
}

function buttonNamed(container: HTMLElement, name: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === name
  )
}

describe('HtmlDocPreview with a large document', () => {
  let container: HTMLDivElement
  let root: Root
  let openSource: ReturnType<typeof vi.fn<() => void>>

  async function render(): Promise<void> {
    const { HtmlDocPreview } = await import('./HtmlDocPreview')
    await act(async () => {
      root.render(
        <TooltipProvider>
          <HtmlDocPreview
            previewId="preview-1"
            filePath="/repo/docs/doc.html"
            relativePath="docs/doc.html"
            worktreeId="wt-1"
            openSource={openSource}
          />
        </TooltipProvider>
      )
    })
  }

  beforeEach(() => {
    failureListeners.length = 0
    progressListeners.length = 0
    openOversize.mockClear()
    openSource = vi.fn<() => void>()
    Object.assign(window, {
      api: {
        docPreview: {
          authorizeDirectory: () => Promise.resolve(true),
          openOversize,
          onLoadFailure: subscribe(failureListeners),
          onLoadProgress: subscribe(progressListeners)
        },
        ui: { writeClipboardText: () => Promise.resolve() },
        browser: { setAnnotationViewportBridge: () => Promise.resolve(true) }
      }
    })
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('shows how much of the document has arrived, in the total unit', async () => {
    await render()
    const lines = container.querySelectorAll('p.h-4')
    // Both lines exist before any count, so the spinner does not hop when the first arrives.
    expect(lines).toHaveLength(2)
    expect(lines[0]?.textContent).toBe('')

    await act(async () => {
      emit(progressListeners, {
        grantId: GRANT_ID,
        relativePath: ENTRY_RELATIVE_PATH,
        loadedBytes: 12 * MB,
        totalBytes: 48 * MB
      })
    })

    expect(container.textContent).toContain('Loading · 12 / 48 MB')
  })

  it('ignores progress for an asset or another preview', async () => {
    await render()

    await act(async () => {
      emit(progressListeners, {
        grantId: GRANT_ID,
        relativePath: 'data/rows.json',
        loadedBytes: MB,
        totalBytes: 30 * MB
      })
      emit(progressListeners, {
        grantId: 'b'.repeat(32),
        relativePath: ENTRY_RELATIVE_PATH,
        loadedBytes: MB,
        totalBytes: 30 * MB
      })
    })

    expect(container.textContent).not.toContain('Loading ·')
  })

  it('offers Open anyway past the cap, then loads the document again with a slow warning', async () => {
    await render()
    const reload = vi.fn()
    Object.assign(container.querySelector('webview')!, { reload })

    await act(async () => {
      emit(failureListeners, {
        grantId: GRANT_ID,
        relativePath: ENTRY_RELATIVE_PATH,
        reason: 'too-large',
        sizeBytes: 120 * MB,
        limitBytes: 100 * MB
      })
    })

    expect(container.textContent).toContain('This document is 120 MB')
    expect(container.textContent).toContain('Previews open documents up to 100 MB right away.')
    expect(buttonNamed(container, 'Open in editor')).toBeDefined()

    await act(async () => {
      buttonNamed(container, 'Open anyway')?.click()
    })

    expect(openOversize).toHaveBeenCalledWith(GRANT_ID)
    expect(reload).toHaveBeenCalledOnce()
    expect(container.textContent).not.toContain('This document is 120 MB')
    expect(container.textContent).toContain('This is a large document, so it may be slow.')
  })

  it('opens the editor from the size panel', async () => {
    await render()

    await act(async () => {
      emit(failureListeners, {
        grantId: GRANT_ID,
        relativePath: ENTRY_RELATIVE_PATH,
        reason: 'too-large',
        sizeBytes: 120 * MB,
        limitBytes: 100 * MB
      })
    })
    await act(async () => {
      buttonNamed(container, 'Open in editor')?.click()
    })

    expect(openSource).toHaveBeenCalledOnce()
    expect(openOversize).not.toHaveBeenCalled()
  })

  it('offers only the editor past the Open anyway ceiling', async () => {
    await render()

    await act(async () => {
      emit(failureListeners, {
        grantId: GRANT_ID,
        relativePath: ENTRY_RELATIVE_PATH,
        reason: 'too-large',
        sizeBytes: 3 * 1024 * MB,
        limitBytes: 100 * MB
      })
    })

    expect(container.textContent).toContain('This document is 3 GB')
    expect(container.textContent).toContain("Documents over 1 GB can't be previewed.")
    expect(buttonNamed(container, 'Open anyway')).toBeUndefined()
    expect(buttonNamed(container, 'Open in editor')).toBeDefined()
  })

  it('tells the reader an old server is why, not that the preview broke', async () => {
    await render()

    await act(async () => {
      emit(failureListeners, {
        grantId: GRANT_ID,
        relativePath: ENTRY_RELATIVE_PATH,
        reason: 'server-outdated'
      })
    })

    expect(container.textContent).toContain(
      "This server runs an older Aster that can't preview large files. It will open once the server updates."
    )
    expect(container.textContent).not.toContain('could not read this file')
    expect(buttonNamed(container, 'Open anyway')).toBeUndefined()
  })
})
