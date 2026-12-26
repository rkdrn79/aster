import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const created: { options: Record<string, unknown>; window: unknown }[] = []
  class FakeBrowserWindow {
    webContents = { on: vi.fn(), once: vi.fn(), send: vi.fn(), isDestroyed: () => false }
    constructor(options: Record<string, unknown>) {
      created.push({ options, window: this })
    }
    on = vi.fn()
    once = vi.fn()
    isDestroyed = () => false
    loadFile = vi.fn(() => Promise.resolve())
    loadURL = vi.fn(() => Promise.resolve())
  }
  return { created, FakeBrowserWindow }
})

vi.mock('electron', () => ({
  app: { isPackaged: true },
  BrowserWindow: mocks.FakeBrowserWindow,
  nativeTheme: { shouldUseDarkColors: false },
  screen: { getDisplayNearestPoint: vi.fn() }
}))
vi.mock('./foreground-activation-policy', () => ({
  isBackgroundLaunch: () => true,
  showWindowWithoutStealingFocus: vi.fn()
}))
vi.mock('./privileged-window-navigation', () => ({
  installPrivilegedWindowNavigationPolicy: vi.fn()
}))
vi.mock('./editable-context-menu-window', () => ({ attachEditableContextMenu: vi.fn() }))
vi.mock('./research-page-window-shortcuts', () => ({ attachResearchWindowShortcuts: vi.fn() }))
vi.mock('./research-side-guests', () => ({
  getResearchSideGuests: () => [],
  isResearchSideFocusedOn: () => false,
  isResearchSideGuest: () => false
}))
vi.mock('../ipc/ui', () => ({ sendToTrustedUIRenderer: vi.fn() }))
vi.mock('./main-window-visual-lifecycle', () => ({ TRAFFIC_LIGHT_RADIUS: 6, TRAFFIC_LIGHT_X: 20 }))

import { openResearchPageWindow, setResearchWindowPreviewWebviews } from './research-page-window'

const store = { getUI: () => ({ uiZoomLevel: 0 }), onUIChanged: () => () => {} }

function open(workspaceId: string): { options: Record<string, unknown>; window: unknown } {
  // The window reads only getUI and onUIChanged from the store.
  openResearchPageWindow(Object.assign(Object.create(null), store), {
    page: 'research-chats',
    workspaceId,
    hostId: null
  })
  const created = mocks.created.at(-1)
  if (!created) {
    throw new Error('no window')
  }
  return created
}

beforeEach(() => {
  mocks.created.length = 0
  setResearchWindowPreviewWebviews(null)
})

describe('a project window and HTML previews', () => {
  it('gets no <webview> tag until the preview-only admission is in place', () => {
    const { options } = open('wt-a')

    expect(options.webPreferences).toMatchObject({ webviewTag: false, sandbox: true })
  })

  it('takes the tag together with the admission that fences it', () => {
    const install = vi.fn()
    setResearchWindowPreviewWebviews(install)

    const { options, window } = open('wt-b')

    expect(options.webPreferences).toMatchObject({ webviewTag: true, sandbox: true })
    expect(install).toHaveBeenCalledWith(window)
  })
})
