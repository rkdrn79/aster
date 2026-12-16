import { createContext, useEffect, useRef, useState, type RefObject } from 'react'
import { ArrowDown, LoaderCircle } from 'lucide-react'
import { translate } from '@/i18n/i18n'

/** What pulling a tab screen down does; null for a screen with nothing to reload. */
export type PhoneRefresh = () => Promise<unknown> | void
export const PhoneRefreshContext = createContext<PhoneRefresh | null>(null)

// Distances are of the damped pull (the finger moves twice as far).
const TRIGGER_PX = 56
const MAX_PULL_PX = 88
// Why a minimum: a refresh that answers from cache would otherwise flash and look like nothing.
const MIN_SHOWN_MS = 700

/**
 * Pull down at the top of a scrolling body to reload it: the finger drags a small arrow, and past
 * the threshold letting go starts the refresh. Plain touch events, so it needs no library and
 * leaves a drag that starts anywhere but the top alone.
 */
export function usePullToRefresh(
  scroller: RefObject<HTMLElement | null>,
  refresh: PhoneRefresh | null
): { pull: number; refreshing: boolean } {
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const refreshRef = useRef(refresh)
  useEffect(() => {
    refreshRef.current = refresh
  }, [refresh])
  const enabled = refresh !== null

  useEffect(() => {
    const element = scroller.current
    if (!element || !enabled) {
      return
    }
    let startY: number | null = null
    let pulled = 0
    const reset = (): void => {
      startY = null
      pulled = 0
      setPull(0)
    }
    const onStart = (event: TouchEvent): void => {
      startY =
        element.scrollTop <= 0 && event.touches.length === 1 ? event.touches[0].clientY : null
      pulled = 0
    }
    const onMove = (event: TouchEvent): void => {
      if (startY === null) {
        return
      }
      const distance = (event.touches[0]?.clientY ?? startY) - startY
      if (distance <= 0 || element.scrollTop > 0) {
        if (pulled !== 0) {
          pulled = 0
          setPull(0)
        }
        return
      }
      pulled = Math.min(MAX_PULL_PX, distance / 2)
      setPull(pulled)
    }
    const onEnd = (): void => {
      const triggered = pulled >= TRIGGER_PX
      reset()
      if (!triggered) {
        return
      }
      setRefreshing(true)
      void Promise.all([
        Promise.resolve(refreshRef.current?.()).catch(() => undefined),
        new Promise((resolve) => window.setTimeout(resolve, MIN_SHOWN_MS))
      ]).finally(() => setRefreshing(false))
    }
    element.addEventListener('touchstart', onStart, { passive: true })
    element.addEventListener('touchmove', onMove, { passive: true })
    element.addEventListener('touchend', onEnd)
    element.addEventListener('touchcancel', reset)
    return () => {
      element.removeEventListener('touchstart', onStart)
      element.removeEventListener('touchmove', onMove)
      element.removeEventListener('touchend', onEnd)
      element.removeEventListener('touchcancel', reset)
    }
  }, [enabled, scroller])

  return { pull, refreshing }
}

/** The arrow that follows the finger, then the spinner while the refresh runs. */
export function PhonePullIndicator({
  pull,
  refreshing
}: {
  pull: number
  refreshing: boolean
}): React.JSX.Element | null {
  if (pull === 0 && !refreshing) {
    return null
  }
  const ready = pull >= TRIGGER_PX
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center"
      style={{
        transform: `translateY(${refreshing ? 8 : pull - 36}px)`,
        opacity: refreshing ? 1 : Math.min(1, pull / TRIGGER_PX)
      }}
      role={refreshing ? 'status' : undefined}
      data-phone-pull-refresh={refreshing ? 'refreshing' : ready ? 'ready' : 'pulling'}
    >
      <span className="flex size-8 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm">
        {refreshing ? (
          <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
        ) : (
          <ArrowDown
            className="size-4 transition-transform duration-150"
            style={{ transform: ready ? 'rotate(180deg)' : undefined }}
            aria-hidden
          />
        )}
        {refreshing ? (
          <span className="sr-only">{translate('web.phone.refreshing', 'Refreshing…')}</span>
        ) : null}
      </span>
    </div>
  )
}
