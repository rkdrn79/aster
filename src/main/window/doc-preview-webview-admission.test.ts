import type { BrowserWindow } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  attachGuestPolicies: vi.fn(),
  isDocPreviewSession: vi.fn()
}))

vi.mock('../browser/browser-manager', () => ({
  browserManager: { attachGuestPolicies: mocks.attachGuestPolicies }
}))
vi.mock('../browser/doc-preview-protocol', () => ({
  isDocPreviewSession: mocks.isDocPreviewSession
}))

import { buildDocPreviewUrl, DOC_PREVIEW_PARTITION } from '../../shared/doc-preview-scheme'
import { recordDocPreviewGrantHost } from '../browser/doc-preview-grant-hosts'
import {
  getDocPreviewGrant,
  mintDocPreviewGrant,
  revokeAllDocPreviewGrants
} from '../browser/doc-preview-grant-registry'
import { installDocPreviewOnlyWebviews } from './doc-preview-webview-admission'

type Handler = (...args: unknown[]) => void

function projectWindow(id = 12) {
  const handlers: Record<string, Handler> = {}
  const contents = {
    id,
    on: (event: string, handler: Handler) => {
      handlers[event] = handler
    },
    send: vi.fn(),
    isDestroyed: () => false
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the installer reads only webContents.id and .on.
  installDocPreviewOnlyWebviews({ webContents: contents } as unknown as BrowserWindow)
  return { handlers, contents }
}

function mintGrant(hostId: number): string {
  const grant = mintDocPreviewGrant({
    owner: { kind: 'local' },
    requestBase: '/repo',
    root: '/repo/reports',
    entryRelativePath: 'reports/index.html',
    browserPageId: `page-${hostId}`
  })
  recordDocPreviewGrantHost(grant.id, { id: hostId, send: vi.fn() })
  return grant.id
}

beforeEach(() => {
  vi.clearAllMocks()
  revokeAllDocPreviewGrants()
})

describe('a project window hosts document previews only', () => {
  it('admits a live preview grant on the preview partition, sandboxed with the link preload', () => {
    const { handlers } = projectWindow()
    const grantId = mintGrant(12)
    const preventDefault = vi.fn()
    const preferences: Record<string, unknown> = {
      partition: DOC_PREVIEW_PARTITION,
      preload: 'attacker.js',
      nodeIntegration: true,
      sandbox: false,
      contextIsolation: false
    }
    const params = { src: buildDocPreviewUrl(grantId, 'reports/index.html'), preload: 'x.js' }

    handlers['will-attach-webview']?.({ preventDefault }, preferences, params)

    expect(preventDefault).not.toHaveBeenCalled()
    expect(params).not.toHaveProperty('preload')
    expect(preferences).toMatchObject({
      partition: DOC_PREVIEW_PARTITION,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      contextIsolation: true,
      webSecurity: true
    })
    expect(String(preferences.preload)).toMatch(/doc-preview-link-preload\.js$/)
  })

  it('refuses any web page, a browsing partition, or a dead grant', () => {
    const { handlers } = projectWindow()
    const grantId = mintGrant(12)
    const attempts: [string, string][] = [
      ['persist:orca-browser', 'https://example.com'],
      [DOC_PREVIEW_PARTITION, 'https://example.com'],
      ['persist:orca-browser', buildDocPreviewUrl(grantId, 'reports/index.html')],
      [DOC_PREVIEW_PARTITION, buildDocPreviewUrl('0'.repeat(32), 'reports/index.html')]
    ]
    for (const [partition, src] of attempts) {
      const preventDefault = vi.fn()
      handlers['will-attach-webview']?.({ preventDefault }, { partition }, { src })
      expect(preventDefault).toHaveBeenCalledOnce()
    }
  })

  it('binds an attached preview guest to this window, and closes anything else', () => {
    const { handlers, contents } = projectWindow()
    mocks.isDocPreviewSession.mockReturnValueOnce(true).mockReturnValueOnce(false)
    const preview = { session: 'preview', close: vi.fn() }
    const stray = { session: 'other', close: vi.fn() }

    handlers['did-attach-webview']?.({}, preview)
    handlers['did-attach-webview']?.({}, stray)

    expect(mocks.attachGuestPolicies).toHaveBeenCalledWith(preview, null, {
      profile: 'workspace-doc',
      host: contents
    })
    expect(stray.close).toHaveBeenCalledOnce()
    expect(mocks.attachGuestPolicies).toHaveBeenCalledOnce()
  })

  it("ends its own grants on reload and close, never the main window's", () => {
    const { handlers } = projectWindow(12)
    const mine = mintGrant(12)
    const mains = mintGrant(1)

    handlers['did-start-navigation']?.({ isMainFrame: true, isSameDocument: false })
    expect(getDocPreviewGrant(mine)).toBeNull()
    expect(getDocPreviewGrant(mains)).not.toBeNull()

    const again = mintGrant(12)
    handlers['destroyed']?.()
    expect(getDocPreviewGrant(again)).toBeNull()
    expect(getDocPreviewGrant(mains)).not.toBeNull()
  })
})
