import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(
  (): { connectionId: string | null | undefined; environmentId: string | null; twin: boolean } => ({
    connectionId: null,
    environmentId: null,
    twin: false
  })
)

vi.mock('@/lib/connection-owner-resolution', () => ({
  getConnectionIdForFileFromState: () => mocks.connectionId
}))
vi.mock('@/lib/worktree-runtime-owner', () => ({
  runtimeEnvironmentIdOrLocalUnlessTwin: () => mocks.environmentId
}))
vi.mock('@/lib/resolve-owner', () => ({ isTwinWorkspace: () => mocks.twin }))

import type { AppState } from '@/store/types'
import { buildDocPreviewGrantRequest } from './doc-preview-grants'

const worktrees = { getKnownWorktreeById: () => ({ id: 'wt-1', path: '/Users/a/project' }) }
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the builder reads only the worktree root; owner lookups are mocked.
const state = worktrees as unknown as AppState

beforeEach(() => {
  mocks.connectionId = null
  mocks.environmentId = null
  mocks.twin = false
})

describe('a local document preview (research hub)', () => {
  it('reads from this disk, the workspace as its base and the document folder as its root', () => {
    expect(
      buildDocPreviewGrantRequest(state, 'wt-1', '/Users/a/project/reports/index.html', {
        allowLocal: true
      })
    ).toEqual({
      owner: { kind: 'local' },
      requestBase: '/Users/a/project',
      root: '/Users/a/project/reports',
      entryRelativePath: 'reports/index.html'
    })
  })

  it('is never minted unless asked for: the Code layout opens a browser tab instead', () => {
    expect(
      buildDocPreviewGrantRequest(state, 'wt-1', '/Users/a/project/reports/index.html')
    ).toBeNull()
  })

  it('refuses an owner that has not resolved, or a twin, rather than read this disk', () => {
    mocks.connectionId = undefined
    expect(
      buildDocPreviewGrantRequest(state, 'wt-1', '/Users/a/project/a.html', { allowLocal: true })
    ).toBeNull()
    mocks.connectionId = null
    mocks.twin = true
    expect(
      buildDocPreviewGrantRequest(state, 'wt-1', '/Users/a/project/a.html', { allowLocal: true })
    ).toBeNull()
  })

  it('keeps a paired server project on its server', () => {
    mocks.environmentId = 'env-1'

    expect(
      buildDocPreviewGrantRequest(state, 'wt-1', '/Users/a/project/a.html', { allowLocal: true })
        ?.owner
    ).toMatchObject({ kind: 'runtime', environmentId: 'env-1' })
  })
})
