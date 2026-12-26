import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DOC_PREVIEW_LOAD_FAILURE_CHANNEL } from '../../shared/doc-preview-scheme'
import { publishDocPreviewFailure, setDocPreviewFailureSink } from './doc-preview-failure-notice'
import {
  docPreviewGrantHost,
  recordDocPreviewGrantHost,
  revokeDocPreviewGrantsHostedBy
} from './doc-preview-grant-hosts'
import {
  getDocPreviewGrant,
  mintDocPreviewGrant,
  revokeAllDocPreviewGrants
} from './doc-preview-grant-registry'

function mint(page: string): string {
  return mintDocPreviewGrant({
    owner: { kind: 'local' },
    root: '/repo/reports',
    requestBase: '/repo',
    entryRelativePath: 'reports/index.html',
    browserPageId: page
  }).id
}

function host(id: number, destroyed = false) {
  return { id, send: vi.fn(), isDestroyed: () => destroyed }
}

beforeEach(() => {
  revokeAllDocPreviewGrants()
  setDocPreviewFailureSink(null)
})

describe('document preview grants per window', () => {
  it("sends a failure to the window that minted the grant, not the main window's sink", () => {
    const mainSink = { send: vi.fn() }
    setDocPreviewFailureSink(mainSink)
    const projectWindow = host(12)
    const grantId = mint('page-a')
    recordDocPreviewGrantHost(grantId, projectWindow)

    publishDocPreviewFailure({ grantId, relativePath: 'reports/x.png', reason: 'unreadable' })

    expect(projectWindow.send).toHaveBeenCalledWith(DOC_PREVIEW_LOAD_FAILURE_CHANNEL, {
      grantId,
      relativePath: 'reports/x.png',
      reason: 'unreadable'
    })
    expect(mainSink.send).not.toHaveBeenCalled()
  })

  it('falls back to the main sink for a grant whose window is gone', () => {
    const mainSink = { send: vi.fn() }
    setDocPreviewFailureSink(mainSink)
    const grantId = mint('page-a')
    recordDocPreviewGrantHost(grantId, host(12, true))

    expect(docPreviewGrantHost(grantId)).toBeNull()
    publishDocPreviewFailure({ grantId, relativePath: 'a', reason: 'unreadable' })
    expect(mainSink.send).toHaveBeenCalledOnce()
  })

  it("a window's reload ends its own grants and leaves another window's live", () => {
    const mainGrant = mint('page-main')
    const windowGrant = mint('page-window')
    recordDocPreviewGrantHost(mainGrant, host(1))
    recordDocPreviewGrantHost(windowGrant, host(12))

    revokeDocPreviewGrantsHostedBy(12)

    expect(getDocPreviewGrant(windowGrant)).toBeNull()
    expect(getDocPreviewGrant(mainGrant)).not.toBeNull()
  })

  it('ends grants nobody can release: no window named, or a closed one', () => {
    const orphan = mint('page-orphan')
    const closed = mint('page-closed')
    recordDocPreviewGrantHost(closed, host(30, true))

    revokeDocPreviewGrantsHostedBy(1)

    expect(getDocPreviewGrant(orphan)).toBeNull()
    expect(getDocPreviewGrant(closed)).toBeNull()
  })
})
