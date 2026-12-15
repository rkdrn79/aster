// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToggleGroup } from '@/components/ui/toggle-group'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ResearchRebuttalStatusChoice } from './ResearchRebuttalStatusChoice'

afterEach(cleanup)

function renderGroup(replyEmpty: boolean, onValueChange = vi.fn()): ReturnType<typeof vi.fn> {
  render(
    <TooltipProvider>
      <ToggleGroup type="single" value="drafting" aria-label="Status" onValueChange={onValueChange}>
        {(['todo', 'drafting', 'done'] as const).map((status) => (
          <ResearchRebuttalStatusChoice
            key={status}
            status={status}
            needsReply={status === 'done' && replyEmpty}
          >
            {status === 'done' ? 'Ready' : status}
          </ResearchRebuttalStatusChoice>
        ))}
      </ToggleGroup>
    </TooltipProvider>
  )
  return onValueChange
}

describe('ResearchRebuttalStatusChoice', () => {
  it('disables Ready for an empty reply and explains why', async () => {
    const onValueChange = renderGroup(true)
    const ready = screen.getByRole('radio', { name: 'Ready' })
    expect(ready).toHaveProperty('disabled', true)
    expect(ready.getAttribute('aria-description')).toBe('Write a reply first, then mark it Ready')
    fireEvent.click(ready)
    expect(onValueChange).not.toHaveBeenCalled()
    const wrapper = ready.parentElement
    expect(wrapper?.tagName).toBe('SPAN')
    if (wrapper) {
      fireEvent.pointerMove(wrapper)
      fireEvent.focus(wrapper)
    }
    expect(
      (await screen.findAllByText('Write a reply first, then mark it Ready')).length
    ).toBeGreaterThan(0)
  })

  it('leaves Ready alone once the reply has text, and the other statuses always', () => {
    const onValueChange = renderGroup(false)
    const ready = screen.getByRole('radio', { name: 'Ready' })
    expect(ready).toHaveProperty('disabled', false)
    expect(ready.getAttribute('aria-description')).toBeNull()
    fireEvent.click(ready)
    expect(onValueChange).toHaveBeenCalledWith('done')
  })

  it('keeps To do and Drafting available for an empty reply', () => {
    renderGroup(true)
    expect(screen.getByRole('radio', { name: 'todo' })).toHaveProperty('disabled', false)
    expect(screen.getByRole('radio', { name: 'drafting' })).toHaveProperty('disabled', false)
  })
})
