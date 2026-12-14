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
