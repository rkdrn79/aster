import { afterEach, describe, expect, it, vi } from 'vitest'
import { DOC_PREVIEW_LOAD_PROGRESS_CHANNEL } from '../../shared/doc-preview-scheme'
import { setDocPreviewFailureSink } from './doc-preview-failure-notice'
import { docPreviewProgressReporter } from './doc-preview-load-progress'

const MB = 1024 * 1024
const GRANT = 'a'.repeat(32)

afterEach(() => {
  setDocPreviewFailureSink(null)
})

describe('docPreviewProgressReporter', () => {
  it('stays quiet for a small file', () => {
    const send = vi.fn()
    setDocPreviewFailureSink({ send })

    const report = docPreviewProgressReporter(GRANT, 'index.html')
    report(MB, MB)

    expect(send).not.toHaveBeenCalled()
  })

  it('sends a few counts for a large file, and always the last one', () => {
    const send = vi.fn()
    setDocPreviewFailureSink({ send })
    let now = 0
    const report = docPreviewProgressReporter(GRANT, 'index.html', () => now)

    report(1 * MB, 48 * MB)
    now += 10
    report(2 * MB, 48 * MB)
    now += 200
    report(12 * MB, 48 * MB)
    now += 1
    report(48 * MB, 48 * MB)

    expect(send.mock.calls.map((call) => call[1].loadedBytes)).toEqual([1 * MB, 12 * MB, 48 * MB])
    expect(send).toHaveBeenLastCalledWith(DOC_PREVIEW_LOAD_PROGRESS_CHANNEL, {
      grantId: GRANT,
      relativePath: 'index.html',
      loadedBytes: 48 * MB,
      totalBytes: 48 * MB
    })
  })
})
