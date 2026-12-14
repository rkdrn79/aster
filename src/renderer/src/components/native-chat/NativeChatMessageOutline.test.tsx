// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { NativeChatMessageOutline } from './NativeChatMessageOutline'
import type { NativeChatMessageRailState } from './use-native-chat-message-rail'

afterEach(cleanup)

function rail(activeId: string | null): NativeChatMessageRailState {
  const items = [
    { id: 'm1', slotIndex: 0, text: 'Plot the loss curves. Then compare seeds.', hasImages: false },
    {
      id: 'm2',
      slotIndex: 2,
      text: 'Fix the caption ```aster-context open panels viewing: figure "enc" ```',
      hasImages: false
    },
    { id: 'm3', slotIndex: 4, text: '', hasImages: true }
  ]
  return {
    ticks: items,
    items,
    activeId,
    onActivate: vi.fn(),
    visible: true,
    outlineFits: true,
    previewId: null,
    focusId: null,
    onFocusItem: vi.fn(),
    previewReply: '',
    onPreview: vi.fn()
  }
}

it('lists a heading per user message and jumps to the one clicked', () => {
  const onSelect = vi.fn()
  render(<NativeChatMessageOutline rail={rail('m2')} onSelect={onSelect} />)
  const outline = screen.getByRole('navigation', { name: 'Outline' })
  const headings = [...outline.querySelectorAll('button')].map((button) => button.textContent)
  expect(headings).toEqual(['Plot the loss curves.', 'Fix the caption', 'Image attachment'])
  expect(screen.getByRole('button', { name: 'Fix the caption' }).getAttribute('aria-current')).toBe(
    'true'
  )
  fireEvent.click(screen.getByRole('button', { name: 'Plot the loss curves.' }))
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }))
})
