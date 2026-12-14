import { useEffect, useRef, useState } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-visibility-interval'

/**
 * The latest result of `read`, re-read on an interval while the window is visible and again
 * whenever `refreshKey` changes (the chat finished a turn). A read that fails keeps the last
 * result: the page that owns the record shows the error. Null until the first read lands, and
 * while `read` is null (this chat has no use for the record).
 */
export function useChatCardPoll<T>(
  read: (() => Promise<T>) | null,
  intervalMs: number,
  refreshKey = 0
): T | null {
  const [value, setValue] = useState<T | null>(null)
  const signature = useRef('')
  useEffect(() => {
    if (!read) {
      signature.current = ''
      setValue(null)
      return
    }
    let active = true
    let reading = false
    const run = async (): Promise<void> => {
      if (reading) {
        return
      }
      reading = true
      try {
        const next = await read()
        const nextSignature = JSON.stringify(next)
        // Why: an unchanged read keeps the old object, so nothing downstream redraws.
        if (active && nextSignature !== signature.current) {
          signature.current = nextSignature
          setValue(next)
        }
      } catch {
        // The last result stands.
      } finally {
        reading = false
      }
    }
    const stop = installWindowVisibilityInterval({ run: () => void run(), intervalMs })
    return () => {
      active = false
      stop()
    }
  }, [read, intervalMs, refreshKey])
  return value
}
