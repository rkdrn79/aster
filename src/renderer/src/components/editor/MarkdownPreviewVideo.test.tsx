// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { documentResourceAccess } from '@/lib/local-file-access'
import { MarkdownPreviewVideo } from './MarkdownPreviewVideo'

const readFile = vi.fn()
const remoteUrl = vi.fn()

beforeEach(() => {
  vi.stubGlobal('api', { fs: { readFile }, mediaPreview: { remoteUrl } })
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  readFile.mockResolvedValue({ mediaUrl: 'orca-media://file/local?revision=1' })
  remoteUrl.mockResolvedValue({
    mediaUrl: 'orca-media://file/remote?revision=1',
    mimeType: 'video/mp4',
    size: 8
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

const access = documentResourceAccess('/notes/readme.md')

describe('Markdown preview video', () => {
  it('plays a video beside the document through its own folder access', async () => {
    const { container } = render(
      <MarkdownPreviewVideo
        src="./demo.mov"
        label="Demo"
        filePath="/notes/readme.md"
        runtimeContext={undefined}
        access={access}
      />
    )
    await waitFor(() =>
      expect(container.querySelector('video')?.getAttribute('src')).toBe(
        'orca-media://file/local?revision=1'
      )
    )
    expect(screen.getByLabelText('Demo').tagName).toBe('VIDEO')
    expect(readFile).toHaveBeenCalledWith({ filePath: '/notes/demo.mov', access })
  })

  it('streams a document on a paired server from its worktree-relative path', async () => {
    const { container } = render(
      <MarkdownPreviewVideo
        src="results/demo.webm"
        filePath="/srv/work/docs/readme.md"
        runtimeContext={{
          target: { kind: 'environment', environmentId: 'env-1' },
          worktreeId: 'wt-1',
          worktreePath: '/srv/work'
        }}
        access={documentResourceAccess('/srv/work/docs/readme.md')}
      />
    )
    await waitFor(() => expect(container.querySelector('video')).not.toBeNull())
    expect(remoteUrl).toHaveBeenCalledWith(
      expect.objectContaining({ environmentId: 'env-1', relativePath: 'docs/results/demo.webm' })
    )
    expect(readFile).not.toHaveBeenCalled()
  })

  it('waits for an owner that is not resolved yet, and reports a refused file', async () => {
    const waiting = render(
      <MarkdownPreviewVideo
        src="demo.mp4"
        filePath="/notes/readme.md"
        runtimeContext={null}
        access={access}
      />
    )
    expect(waiting.container.querySelector('video')).toBeNull()
    expect(readFile).not.toHaveBeenCalled()
    waiting.unmount()
    readFile.mockRejectedValue(new Error('denied'))
    render(
      <MarkdownPreviewVideo
        src="demo.mp4"
        filePath="/notes/readme.md"
        runtimeContext={undefined}
        access={access}
      />
    )
    expect(await screen.findByText('Video unavailable')).toBeInTheDocument()
  })
})
