import { useCallback, useMemo, useRef } from 'react'
import { useImeEnterGestureOwnership } from '@/lib/ime-composition-keyboard-event'

/**
 * The composer's IME Enter owner. A Hangul Enter whose platform sends no redispatch submits
 * through the send the composer registers once it has built one.
 */
export function useNativeChatImeEnterGesture(): {
  imeEnterGesture: NativeChatImeEnterGesture
  submitHangulEnterWith: (submit: () => void) => void
} {
  const submitRef = useRef<() => void>(() => {})
  const ownership = useImeEnterGestureOwnership({
    onHangulEnter: () => submitRef.current()
  })
  const submitRegistered = useCallback(() => submitRef.current(), [])
  const imeEnterGesture = useMemo(
    () => ({ ...ownership, submitRegistered }),
    [ownership, submitRegistered]
  )
  return {
    imeEnterGesture,
    submitHangulEnterWith: (submit) => {
      submitRef.current = submit
    }
  }
}

export type NativeChatImeEnterGesture = ReturnType<typeof useImeEnterGestureOwnership> & {
  /** Runs the send the composer registered, as its Send button would (a notice's Send again). */
  submitRegistered: () => void
}
