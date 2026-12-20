// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { NativeChatComposerNotices } from './NativeChatComposerNotices'
import { structuredSessionNotices } from './native-chat-structured-session-notices'
import { useNativeChatImeEnterGesture } from './use-native-chat-ime-enter-gesture'

afterEach(cleanup)

const BUSY = "The server is busy, so your message hasn't been sent yet."

function notices(onResend: (() => void) | null) {
  return structuredSessionNotices({
    launch: { lifecycle: null, failure: null, retry: () => {} },
    agentLabel: 'Claude',
    sessionError: BUSY,
    composerError: null,
    onResend
  })
}

it('offers Send again beside a message the busy server never got', () => {
  const onResend = vi.fn()
  render(<NativeChatComposerNotices notices={notices(onResend)} />)
  expect(screen.getByText(BUSY)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Send again' }))
  expect(onResend).toHaveBeenCalledTimes(1)
})

it('offers no Send again when the message may already be in the chat', () => {
  render(<NativeChatComposerNotices notices={notices(null)} />)
  expect(screen.queryByRole('button', { name: 'Send again' })).toBeNull()
})

it('sends through whatever send the composer registered last', () => {
  const { result, rerender } = renderHook(() => useNativeChatImeEnterGesture())
  const first = vi.fn()
  const latest = vi.fn()
  const gesture = result.current.imeEnterGesture
  act(() => {
    result.current.submitHangulEnterWith(first)
    result.current.submitHangulEnterWith(latest)
  })
  gesture.submitRegistered()
  expect(first).not.toHaveBeenCalled()
  expect(latest).toHaveBeenCalledTimes(1)
  // The same object across renders, so the composer handle is not rebuilt each render.
  rerender()
  expect(result.current.imeEnterGesture).toBe(gesture)
})
