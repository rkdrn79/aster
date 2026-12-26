import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
  isTrustedBrowserRenderer: vi.fn(),
  isResearchProjectWindowRenderer: vi.fn()
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => {
      mocks.handlers.set(channel, handler)
    },
    on: vi.fn()
  }
}))
vi.mock('./browser-renderer-trust', () => ({
  isTrustedBrowserRenderer: mocks.isTrustedBrowserRenderer
}))
vi.mock('../window/research-page-window', () => ({
  isResearchProjectWindowRenderer: mocks.isResearchProjectWindowRenderer
}))
vi.mock('../browser/doc-preview-guest-policy', () => ({ reportDocPreviewLinkClick: vi.fn() }))
vi.mock('../browser/browser-manager', () => ({
  browserManager: { getGuestWebContentsId: () => null }
}))

import {
  registerDocPreviewGrantHandlers,
  type DocPreviewGrantRequest
} from './doc-preview-grant-ipc'
import { docPreviewGrantHost } from '../browser/doc-preview-grant-hosts'
import {
  getDocPreviewGrant,
  revokeAllDocPreviewGrants
} from '../browser/doc-preview-grant-registry'
import { DOC_PREVIEW_MINT_GRANT_CHANNEL } from '../../shared/doc-preview-scheme'

const LOCAL: DocPreviewGrantRequest = {
  owner: { kind: 'local' },
  requestBase: '/Users/alice/project',
  root: '/Users/alice/project/reports',
  entryRelativePath: 'reports/index.html',
  browserPageId: 'research-html-abc-1'
}

const projectWindow = { id: 12, send: vi.fn(), isDestroyed: () => false }

function mint(request: DocPreviewGrantRequest, sender: unknown = projectWindow): string {
  const result: unknown = mocks.handlers.get(DOC_PREVIEW_MINT_GRANT_CHANNEL)?.({ sender }, request)
  if (typeof result !== 'object' || result === null || !('grantId' in result)) {
    throw new Error('mint returned no grant')
  }
  return String(result.grantId)
}

beforeEach(() => {
  mocks.handlers.clear()
  vi.clearAllMocks()
  revokeAllDocPreviewGrants()
  mocks.isTrustedBrowserRenderer.mockReturnValue(false)
  mocks.isResearchProjectWindowRenderer.mockReturnValue(true)
  registerDocPreviewGrantHandlers()
})

describe('document preview grants from a project window', () => {
  it('mints a local grant for a project window and remembers it as the host', () => {
    const grantId = mint(LOCAL)

    expect(getDocPreviewGrant(grantId)?.owner).toEqual({ kind: 'local' })
    expect(docPreviewGrantHost(grantId)?.id).toBe(12)
    expect(mocks.isResearchProjectWindowRenderer).toHaveBeenCalledWith(projectWindow)
  })

  it('refuses a sender that is neither the main window nor a project window', () => {
    mocks.isResearchProjectWindowRenderer.mockReturnValue(false)

    expect(() => mint(LOCAL)).toThrow(/Untrusted/)
  })

  it('refuses a local grant whose base is not an absolute path on this disk', () => {
    expect(() => mint({ ...LOCAL, requestBase: 'project' })).toThrow(/Invalid/)
    expect(() => mint({ ...LOCAL, root: 'reports' })).toThrow(/Invalid/)
  })
})
