import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(
  (): { owner: Record<string, unknown> | null; environmentId: string | null } => ({
    owner: { kind: 'local' },
    environmentId: null
  })
)

vi.mock('@/lib/doc-preview-grants', () => ({
  buildDocPreviewGrantRequest: (
    _state: unknown,
    _worktreeId: string,
    _filePath: string,
    options: { allowLocal?: boolean }
  ) =>
    mocks.owner && (mocks.owner.kind !== 'local' || options.allowLocal)
      ? { owner: mocks.owner, requestBase: '/repo', root: '/repo/reports', entryRelativePath: 'x' }
      : null
}))
vi.mock('@/lib/resolve-owner', () => ({
  runtimeEnvironmentIdUnlessTwin: () => mocks.environmentId
}))

import type { AppState } from '@/store/types'
import {
  researchHtmlPreviewable,
  researchHtmlView,
  resetResearchHtmlViews,
  setResearchHtmlView
} from './research-html-view'

const report = {
  worktreeId: 'wt-1',
  filePath: '/repo/reports/index.html',
  mode: 'edit' as const
}

function stateWithCapabilities(capabilities?: string[]): AppState {
  const state = {
    runtimeStatusByEnvironmentId: new Map([['env-1', { status: { capabilities } }]])
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the check reads only this map; the grant builder is mocked.
  return state as unknown as AppState
}

beforeEach(() => {
  resetResearchHtmlViews()
  mocks.owner = { kind: 'local' }
  mocks.environmentId = null
})

describe('an HTML file in the hub', () => {
  it('opens rendered by default, and remembers View source per file for the session', () => {
    const other = { worktreeId: 'wt-1', filePath: '/repo/reports/other.html' }
    expect(researchHtmlView(report)).toBe('preview')

    setResearchHtmlView(report, 'source')

    expect(researchHtmlView(report)).toBe('source')
    expect(researchHtmlView(other)).toBe('preview')
    expect(researchHtmlView({ ...report, worktreeId: 'wt-2' })).toBe('preview')
    setResearchHtmlView(report, 'preview')
    expect(researchHtmlView(report)).toBe('preview')
  })

  it('renders a local or paired HTML file opened for editing, .htm too', () => {
    const state = stateWithCapabilities()
    expect(researchHtmlPreviewable(state, report)).toBe(true)
    expect(researchHtmlPreviewable(state, { ...report, filePath: '/repo/a.HTM' })).toBe(true)
    mocks.owner = { kind: 'runtime', environmentId: 'env-1' }
    mocks.environmentId = 'env-1'
    expect(researchHtmlPreviewable(state, report)).toBe(true)
  })

  it('keeps the editor for markdown, diffs, artifacts and owners a preview cannot read', () => {
    const state = stateWithCapabilities()
    expect(researchHtmlPreviewable(state, { ...report, filePath: '/repo/README.md' })).toBe(false)
    expect(researchHtmlPreviewable(state, { ...report, mode: 'diff' })).toBe(false)
    expect(researchHtmlPreviewable(state, { ...report, terminalArtifactGrantId: 'g' })).toBe(false)
    mocks.owner = { kind: 'ssh', connectionId: 'ssh-1' }
    expect(researchHtmlPreviewable(state, report)).toBe(false)
    mocks.owner = null
    expect(researchHtmlPreviewable(state, report)).toBe(false)
  })

  it('keeps the editor on a paired server too old to serve previews', () => {
    mocks.owner = { kind: 'runtime', environmentId: 'env-1' }
    mocks.environmentId = 'env-1'

    expect(researchHtmlPreviewable(stateWithCapabilities(['files.read']), report)).toBe(false)
  })
})
