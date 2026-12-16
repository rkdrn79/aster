// @vitest-environment happy-dom
import { render } from '@testing-library/react'
import type { ToasterProps } from 'sonner'
import { expect, it, vi } from 'vitest'

const captured: { props: ToasterProps | null } = vi.hoisted(() => ({ props: null }))

vi.mock('sonner', () => ({
  Toaster: (props: ToasterProps) => {
    captured.props = props
    return null
  }
}))
vi.mock('@/store', () => ({
  useAppStore: (selector: (state: { settings: { theme: string } }) => unknown) =>
    selector({ settings: { theme: 'dark' } })
}))

import { Toaster } from './sonner'

it('keeps toasts above the status bar and lets the hub raise them above its composer', () => {
  render(<Toaster />)
  // The hub sets this variable; everywhere else the old 2.5rem clearance applies.
  const bottom = 'var(--aster-toast-bottom-offset, calc(2.5rem + env(safe-area-inset-bottom, 0px)))'
  expect(captured.props?.offset).toEqual({ bottom })
  expect(captured.props?.mobileOffset).toEqual({ bottom })
})

it('keeps Korean words whole when a toast wraps, and leaves other languages alone', async () => {
  const { i18n } = await import('@/i18n/i18n')
  await i18n.changeLanguage('ko')
  // The app's call sites pass their own toastOptions; they must not replace the class.
  render(<Toaster toastOptions={{ className: 'font-sans text-sm' }} />)
  expect(captured.props?.toastOptions?.classNames?.content).toBe('break-keep')
  expect(captured.props?.toastOptions?.className).toBe('font-sans text-sm')
  await i18n.changeLanguage('en')
  render(<Toaster toastOptions={{ className: 'font-sans text-sm' }} />)
  expect(captured.props?.toastOptions?.classNames?.content).toBeUndefined()
})
