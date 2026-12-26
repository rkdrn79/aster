// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ORCA_WORKTREE_FILE_CHANGE_EVENT } from '@/hooks/worktree-file-change-event'
import type { FsChangeEvent } from '../../../../shared/filesystem-entry-types'
import {
  HTML_LIVE_RELOAD_DEBOUNCE_MS,
  HTML_LIVE_RELOAD_MAX_WAIT_MS,
  htmlPreviewChangeMatters,
  useResearchHtmlLiveReload
} from './use-research-html-live-reload'

const DOCUMENT = { worktreePath: '/repo', filePath: '/repo/reports/index.html' }

function batch(events: FsChangeEvent[], worktreePath = '/repo') {
  return { worktreePath, events }
}

function emit(events: FsChangeEvent[], runtimeEnvironmentId: string | null = null): void {
  act(() => {
    window.dispatchEvent(
      new CustomEvent(ORCA_WORKTREE_FILE_CHANGE_EVENT, {
        detail: { payload: batch(events), runtimeEnvironmentId }
      })
    )
  })
}

const update = (absolutePath: string): FsChangeEvent => ({ kind: 'update', absolutePath })

describe('which changes reload an HTML preview', () => {
  it('the document itself, and the styles, scripts and images in its folder or below', () => {
    for (const path of [
      '/repo/reports/index.html',
      '/repo/reports/style.css',
      '/repo/reports/app.js',
      '/repo/reports/img/fig.png',
      '/repo/reports/data/metrics.json'
    ]) {
      expect(htmlPreviewChangeMatters(batch([update(path)]), DOCUMENT)).toBe(true)
    }
  })

  it('not a file outside its folder, a non-asset, a directory, or another workspace', () => {
    expect(htmlPreviewChangeMatters(batch([update('/repo/train.py')]), DOCUMENT)).toBe(false)
    expect(htmlPreviewChangeMatters(batch([update('/repo/other/a.css')]), DOCUMENT)).toBe(false)
    expect(htmlPreviewChangeMatters(batch([update('/repo/reports/run.log')]), DOCUMENT)).toBe(false)
    expect(
      htmlPreviewChangeMatters(
        batch([{ kind: 'create', absolutePath: '/repo/reports/img', isDirectory: true }]),
        DOCUMENT
      )
    ).toBe(false)
    expect(
      htmlPreviewChangeMatters(batch([update('/other/reports/index.html')], '/other'), DOCUMENT)
    ).toBe(false)
  })

  it('a rename onto the document, and an overflow that names nothing', () => {
    const rename: FsChangeEvent = {
      kind: 'rename',
      absolutePath: '/repo/reports/index.html',
      oldAbsolutePath: '/repo/reports/.index.html.tmp'
    }
    expect(htmlPreviewChangeMatters(batch([rename]), DOCUMENT)).toBe(true)
    expect(
      htmlPreviewChangeMatters(batch([{ kind: 'overflow', absolutePath: '/repo' }]), DOCUMENT)
    ).toBe(true)
  })
})

describe('reloading as files change', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function mount(props: { visible?: boolean; runtimeEnvironmentId?: string | null } = {}) {
    const reload = vi.fn()
    const hook = renderHook(
      ({ visible }: { visible: boolean }) =>
        useResearchHtmlLiveReload({
          enabled: true,
          visible,
          worktreePath: '/repo',
          runtimeEnvironmentId: props.runtimeEnvironmentId ?? null,
          filePath: DOCUMENT.filePath,
          reload
        }),
      { initialProps: { visible: props.visible ?? true } }
    )
    return { reload, hook }
  }

  it('reloads once for a burst of writes, after they settle', () => {
    const { reload } = mount()

    emit([update('/repo/reports/index.html')])
    emit([update('/repo/reports/style.css')])
    act(() => vi.advanceTimersByTime(HTML_LIVE_RELOAD_DEBOUNCE_MS - 50))
    emit([update('/repo/reports/img/fig.png')])
    act(() => vi.advanceTimersByTime(HTML_LIVE_RELOAD_DEBOUNCE_MS - 1))
    expect(reload).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(1))
    expect(reload).toHaveBeenCalledOnce()
  })

  it('still reloads under writes that never pause', () => {
    const { reload } = mount()

    for (let elapsed = 0; elapsed < HTML_LIVE_RELOAD_MAX_WAIT_MS; elapsed += 100) {
      emit([update('/repo/reports/index.html')])
      act(() => vi.advanceTimersByTime(100))
    }

    expect(reload).toHaveBeenCalledOnce()
  })

  it("ignores another host's change at the same path, and unrelated files", () => {
    const { reload } = mount()

    emit([update('/repo/reports/index.html')], 'env-1')
    emit([update('/repo/notes.md')])
    act(() => vi.advanceTimersByTime(HTML_LIVE_RELOAD_MAX_WAIT_MS))

    expect(reload).not.toHaveBeenCalled()
  })

  it("follows a paired server's watch for a server project", () => {
    const { reload } = mount({ runtimeEnvironmentId: 'env-1' })

    emit([update('/repo/reports/index.html')], 'env-1')
    act(() => vi.advanceTimersByTime(HTML_LIVE_RELOAD_DEBOUNCE_MS))

    expect(reload).toHaveBeenCalledOnce()
  })

  it('waits while hidden and reloads once shown again', () => {
    const { reload, hook } = mount({ visible: false })

    emit([update('/repo/reports/index.html')])
    act(() => vi.advanceTimersByTime(HTML_LIVE_RELOAD_DEBOUNCE_MS))
    expect(reload).not.toHaveBeenCalled()

    hook.rerender({ visible: true })
    expect(reload).toHaveBeenCalledOnce()
  })
})
