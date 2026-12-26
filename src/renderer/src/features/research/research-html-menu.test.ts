import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  openExternally: vi.fn(),
  writeClipboardText: vi.fn()
}))

vi.mock('@/components/browser-pane/workspace-doc/doc-preview-document-actions', () => ({
  openDocPreviewExternally: mocks.openExternally
}))
vi.mock('@/store', () => ({ useAppStore: { getState: () => ({}) } }))
vi.mock('@/lib/worktree-runtime-owner', () => ({
  runtimeEnvironmentIdOrLocalUnlessTwin: () => 'env-1'
}))
vi.mock('@/lib/doc-preview-grants', () => ({ buildDocPreviewGrantRequest: () => null }))

import { researchHtmlMenuItems } from './research-html-menu'
import { researchHtmlView, resetResearchHtmlViews } from './research-html-view'

const file = {
  worktreeId: 'wt-1',
  filePath: '/srv/project/reports/index.html',
  relativePath: 'reports/index.html'
}

beforeEach(() => {
  vi.clearAllMocks()
  resetResearchHtmlViews()
  vi.stubGlobal('window', { api: { ui: { writeClipboardText: mocks.writeClipboardText } } })
})

describe('the HTML panel menu', () => {
  it('lists View source, Open in browser, Reload and Copy path while rendered', () => {
    const reload = vi.fn()
    const items = researchHtmlMenuItems('preview', file, { reload })

    expect(items.map((item) => item.label)).toEqual([
      'View source',
      'Open in browser',
      'Reload',
      'Copy path'
    ])
    items.find((item) => item.id === 'html-reload')?.onSelect()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('lists Preview instead of View source, and no Reload, on the source', () => {
    const items = researchHtmlMenuItems('source', file)

    expect(items.map((item) => item.label)).toEqual(['Preview', 'Open in browser', 'Copy path'])
  })

  it('flips the same panel between the page and its source', () => {
    researchHtmlMenuItems('preview', file)[0].onSelect()
    expect(researchHtmlView(file)).toBe('source')

    researchHtmlMenuItems('source', file)[0].onSelect()
    expect(researchHtmlView(file)).toBe('preview')
  })

  it("hands the file to the system's own app, resolved against today's owner", () => {
    researchHtmlMenuItems('source', file)[1].onSelect()

    expect(mocks.openExternally).toHaveBeenCalledWith({
      filePath: file.filePath,
      relativePath: file.relativePath,
      worktreeId: 'wt-1',
      runtimeEnvironmentId: 'env-1',
      externalSshTargetId: null
    })
  })

  it("prefers the preview's own open action and copies the absolute path", () => {
    const openInBrowser = vi.fn()
    const items = researchHtmlMenuItems('preview', file, { openInBrowser })

    items[1].onSelect()
    items.at(-1)?.onSelect()

    expect(openInBrowser).toHaveBeenCalledOnce()
    expect(mocks.openExternally).not.toHaveBeenCalled()
    expect(mocks.writeClipboardText).toHaveBeenCalledWith('/srv/project/reports/index.html')
  })
})
