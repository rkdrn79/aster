// @vitest-environment happy-dom
import { useRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('@/store', () => ({ useAppStore: { getState: () => ({ keybindings: undefined }) } }))
vi.mock('@/lib/shortcut-platform', () => ({ getShortcutPlatform: () => 'darwin' }))

import { useResearchWritingCompileKey } from './use-research-writing-compile-key'

function Writing({ compile }: { compile: () => void }): React.JSX.Element {
  const anchor = useRef<HTMLDivElement>(null)
  useResearchWritingCompileKey(anchor, compile)
  return (
    <>
      <section data-research-writing="">
        <textarea aria-label="TeX source" />
        <canvas aria-label="PDF page" />
        <div ref={anchor} />
      </section>
      <textarea aria-label="Chat composer" />
    </>
  )
}

const cmdOptB = { key: '∫', code: 'KeyB', metaKey: true, altKey: true }

afterEach(cleanup)

it('compiles on ⌘⌥B from anywhere in its Writing, once per press, and not from outside', () => {
  const compile = vi.fn()
  render(<Writing compile={compile} />)
  fireEvent.keyDown(screen.getByLabelText('TeX source'), cmdOptB)
  expect(compile).toHaveBeenCalledOnce()
  fireEvent.keyDown(screen.getByLabelText('TeX source'), { ...cmdOptB, repeat: true })
  fireEvent.keyDown(screen.getByLabelText('Chat composer'), cmdOptB)
  expect(compile).toHaveBeenCalledOnce()
})

it('compiles from the body after a click on the PDF, which focuses nothing', () => {
  const compile = vi.fn()
  render(<Writing compile={compile} />)
  fireEvent.keyDown(document.body, cmdOptB)
  expect(compile).not.toHaveBeenCalled()
  fireEvent.pointerDown(screen.getByLabelText('PDF page'))
  fireEvent.keyDown(document.body, cmdOptB)
  expect(compile).toHaveBeenCalledOnce()
  fireEvent.pointerDown(screen.getByLabelText('Chat composer'))
  fireEvent.keyDown(document.body, cmdOptB)
  expect(compile).toHaveBeenCalledOnce()
})
