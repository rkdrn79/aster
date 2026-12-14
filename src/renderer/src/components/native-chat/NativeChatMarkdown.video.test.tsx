// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { NativeChatMarkdown } from './NativeChatMarkdown'
import { NativeChatMarkdownImageOwnerContext } from './native-chat-markdown-image-owner'
import { getDefaultSettings } from '../../../../shared/constants'
import { useAppStore } from '@/store'

type Owner = NonNullable<
  React.ComponentProps<typeof NativeChatMarkdownImageOwnerContext.Provider>['value']
>

const readFile = vi.fn()
const remoteUrl = vi.fn()

const localOwner: Owner = {
  fileLinkContext: {
    worktreeId: 'wt-1',
    worktreePath: '/repo/worktree',
    runtimeEnvironmentId: null,
    sourceTabId: 'tab-1'
  },
  runtimeContext: {
    target: { kind: 'local' },
    worktreeId: 'wt-1',
    worktreePath: '/repo/worktree',
    expectedExecutionHostId: 'local'
  },
  isVisible: true
}

const remoteOwner: Owner = {
  fileLinkContext: {
    worktreeId: 'wt-1',
    worktreePath: '/srv/work',
    runtimeEnvironmentId: 'env-1',
    sourceTabId: 'tab-1'
  },
  runtimeContext: {
    target: { kind: 'environment', environmentId: 'env-1' },
    worktreeId: 'wt-1',
    worktreePath: '/srv/work',
    expectedExecutionHostId: 'local'
  },
  isVisible: true
}

function Transcript({
  content,
  owner = localOwner
}: {
  content: string
  owner?: Owner
}): React.JSX.Element {
  return (
    <TooltipProvider>
      <NativeChatMarkdownImageOwnerContext.Provider value={owner}>
        <NativeChatMarkdown content={content} variant="document" />
      </NativeChatMarkdownImageOwnerContext.Provider>
    </TooltipProvider>
  )
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', undefined)
  vi.stubGlobal('api', { fs: { readFile }, mediaPreview: { remoteUrl } })
  useAppStore.setState({
    ...useAppStore.getInitialState(),
    settings: getDefaultSettings('/home/test')
  })
  readFile.mockResolvedValue({
    content: '',
    isBinary: true,
    mimeType: 'video/mp4',
    mediaUrl: 'orca-media://file/local-token?revision=1'
  })
  remoteUrl.mockResolvedValue({
    mediaUrl: 'orca-media://file/remote-token?revision=1',
    mimeType: 'video/mp4',
    size: 10
  })
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('native chat Markdown video', () => {
  it('plays a web video from its own address, in a video element instead of an image', async () => {
    const { container } = render(<Transcript content="![Demo](https://example.com/run.webm)" />)
    await waitFor(() =>
      expect(container.querySelector('video')?.getAttribute('src')).toBe(
        'https://example.com/run.webm'
      )
    )
    expect(container.querySelector('video')?.hasAttribute('controls')).toBe(true)
    expect(screen.getByLabelText('Demo').tagName).toBe('VIDEO')
    expect(container.querySelector('img')).toBeNull()
    expect(readFile).not.toHaveBeenCalled()
  })

  it.each(['clip.mp4', 'clip.mov', 'clip.webm'])(
    'streams the local workspace file %s through orca-media',
    async (name) => {
      const { container } = render(<Transcript content={`![](results/${name})`} />)
      await waitFor(() =>
        expect(container.querySelector('video')?.getAttribute('src')).toBe(
          'orca-media://file/local-token?revision=1'
        )
      )
      expect(readFile).toHaveBeenCalledWith({
        filePath: `/repo/worktree/results/${name}`,
        access: { kind: 'chat-image' }
      })
      expect(remoteUrl).not.toHaveBeenCalled()
    }
  )

  it('asks a paired server for a remote workspace file through its relative path', async () => {
    const { container } = render(<Transcript content="![](results/clip.mp4)" owner={remoteOwner} />)
    await waitFor(() =>
      expect(container.querySelector('video')?.getAttribute('src')).toBe(
        'orca-media://file/remote-token?revision=1'
      )
    )
    expect(remoteUrl).toHaveBeenCalledWith(
      expect.objectContaining({ environmentId: 'env-1', relativePath: 'results/clip.mp4' })
    )
    expect(readFile).not.toHaveBeenCalled()
  })

  it('keeps a link to a video and plays the video beneath it', async () => {
    const { container } = render(<Transcript content="See [the run](results/clip.mp4) now." />)
    await waitFor(() => expect(container.querySelector('video')).not.toBeNull())
    expect(screen.getByRole('link', { name: 'the run' })).toBeInTheDocument()
  })

  it('leaves images, documents and ordinary links alone', async () => {
    const { container } = render(
      <Transcript
        content={'![Chart](chart.png)\n\n[Paper](paper.pdf)\n\n[Site](https://example.com)'}
      />
    )
    await waitFor(() => expect(screen.getByRole('link', { name: 'Paper' })).toBeInTheDocument())
    expect(container.querySelector('video')).toBeNull()
    expect(readFile.mock.calls.map(([request]) => request.filePath)).toEqual([
      '/repo/worktree/chart.png'
    ])
  })

  it('says so when the file cannot be played, and never reads a path outside the workspace on a remote chat', async () => {
    readFile.mockRejectedValue(new Error('denied'))
    const first = render(<Transcript content="![](missing.mp4)" />)
    expect(await screen.findByText('Video unavailable')).toBeInTheDocument()
    first.unmount()
    render(<Transcript content="![](/etc/other/clip.mp4)" owner={remoteOwner} />)
    expect(await screen.findByText('Video unavailable')).toBeInTheDocument()
    expect(remoteUrl).not.toHaveBeenCalled()
  })
})
