// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as ResearchFileReader from './research-file-reader'

const mocks = vi.hoisted(() => ({
  requestRemoteMediaUrl: vi.fn(),
  readResearchImageBlobUrl: vi.fn()
}))
vi.mock('@/runtime/runtime-media-url', () => ({
  requestRemoteMediaUrl: mocks.requestRemoteMediaUrl
}))
vi.mock('@/runtime/runtime-paged-file-read', () => ({
  pinRemoteFileAddress: (address: object) => ({ ...address, expectedEnvironmentPairingRevision: 4 })
}))
vi.mock('./research-file-reader', async (importOriginal) => ({
  ...(await importOriginal<typeof ResearchFileReader>()),
  readResearchImageBlobUrl: mocks.readResearchImageBlobUrl
}))

import { MEDIA_OUTSIDE_PROJECT, useResearchMediaUrl } from './research-media-url'
import { renderHook, waitFor } from '@testing-library/react'

const paired = { hostId: 'runtime:env-1', workspaceId: 'wt-1', workspacePath: '/srv/work' } as const

afterEach(() => {
  vi.clearAllMocks()
})

describe('research media on a paired server', () => {
  it('plays a video through a range-read grant for the Run workspace', async () => {
    mocks.requestRemoteMediaUrl.mockResolvedValue({
      url: 'orca-media://file/token?revision=1',
      mimeType: 'video/mp4',
      size: 2048
    })
    const { result } = renderHook(() => useResearchMediaUrl(paired, ['runs/a/clip.mp4'], true))
    await waitFor(() => expect(result.current.url).toBe('orca-media://file/token?revision=1'))
    expect(mocks.requestRemoteMediaUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        target: { kind: 'environment', environmentId: 'env-1' },
        relativePath: 'runs/a/clip.mp4',
        expectedEnvironmentPairingRevision: 4
      })
    )
  })

  it('says where video and audio play when the host cannot stream them', async () => {
    mocks.requestRemoteMediaUrl.mockResolvedValue(null)
    const { result } = renderHook(() => useResearchMediaUrl(paired, ['runs/a/voice.mp3'], true))
    await waitFor(() => expect(result.current.error).toMatch(/local projects and .* paired server/))
    expect(result.current.url).toBeNull()
  })

  it('refuses a path outside the workspace without asking for a grant', async () => {
    const { result } = renderHook(() =>
      useResearchMediaUrl(paired, ['../elsewhere/clip.mp4'], true)
    )
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(mocks.requestRemoteMediaUrl).not.toHaveBeenCalled()
    expect(MEDIA_OUTSIDE_PROJECT).toBeTruthy()
  })
})
