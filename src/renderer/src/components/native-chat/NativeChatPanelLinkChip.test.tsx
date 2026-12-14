// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('./NativeChatInlineVisual', () => ({ NativeChatInlineVisual: () => null }))

import { NativeChatMarkdown } from './NativeChatMarkdown'
import { NativeChatPanelLinkContext } from './NativeChatPanelLinkChip'
import {
  NativeChatDisclosureContext,
  useNativeChatDisclosures
} from './native-chat-disclosure-store'

afterEach(cleanup)

function Reply({
  content,
  open
}: {
  content: string
  open: ((link: { kind: string; target?: string }) => void) | null
}): React.JSX.Element {
  const disclosures = useNativeChatDisclosures()
  return (
    <NativeChatDisclosureContext.Provider value={disclosures}>
      <NativeChatPanelLinkContext.Provider value={open}>
        <NativeChatMarkdown rowKey="reply" content={content} variant="document" />
      </NativeChatPanelLinkContext.Provider>
    </NativeChatDisclosureContext.Provider>
  )
}

it('renders an agent panel link as a chip that opens the panel only when clicked', () => {
  const open = vi.fn()
  render(
    <Reply
      open={open}
      content="The curve is in [the encoder figure](aster://panel/figures?target=encoder)."
    />
  )
  const chip = screen.getByRole('button', { name: 'the encoder figure' })
  expect(chip.dataset.asterPanelLink).toBe('figures')
  expect(open).not.toHaveBeenCalled()
  fireEvent.click(chip)
  expect(open).toHaveBeenCalledWith({ kind: 'figures', target: 'encoder' })
})

it('shows a plain label without a dock, and drops other aster links', () => {
  const view = render(
    <Reply open={null} content="See [runs](aster://panel/runs) and [pair](aster://pair?code=1)." />
  )
  expect(screen.queryByRole('button')).toBeNull()
  expect(view.container.querySelector('[data-aster-panel-link="runs"]')?.textContent).toBe('runs')
  expect(view.container.querySelector('a[href^="aster:"]')).toBeNull()
})
