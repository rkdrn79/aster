// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ResearchRebuttalDraftField } from './ResearchRebuttalDraftField'
import { charLimitNote } from './ResearchRebuttalOutputCard'

afterEach(cleanup)

describe('ResearchRebuttalDraftField', () => {
  it('saves what was typed, then reports it on Cmd+Enter', async () => {
    const onSave = vi.fn(async () => null)
    const onSubmitShortcut = vi.fn()
    render(
      <ResearchRebuttalDraftField
        label="Reply"
        value=""
        onSave={onSave}
        onSubmitShortcut={onSubmitShortcut}
      />
    )
    const box = screen.getByRole('textbox', { name: 'Reply' })
    fireEvent.change(box, { target: { value: 'We added the runs.' } })
    fireEvent.keyDown(box, { key: 'Enter', metaKey: true })
    await waitFor(() => expect(onSubmitShortcut).toHaveBeenCalledWith('We added the runs.'))
    expect(onSave).toHaveBeenCalledWith('We added the runs.', '')
  })

  it('does not report when the save failed', async () => {
    const onSave = vi.fn(async () => 'changed on disk')
    const onSubmitShortcut = vi.fn()
    render(
      <ResearchRebuttalDraftField
        label="Reply"
        value=""
        onSave={onSave}
        onSubmitShortcut={onSubmitShortcut}
      />
    )
    const box = screen.getByRole('textbox', { name: 'Reply' })
    fireEvent.change(box, { target: { value: 'Draft' } })
    fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('changed on disk'))
    expect(onSubmitShortcut).not.toHaveBeenCalled()
  })

  it('leaves plain Enter to the text', () => {
    const onSubmitShortcut = vi.fn()
    render(
      <ResearchRebuttalDraftField
        label="Reply"
        value="Hello"
        onSave={async () => null}
        onSubmitShortcut={onSubmitShortcut}
      />
    )
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Reply' }), { key: 'Enter' })
    expect(onSubmitShortcut).not.toHaveBeenCalled()
  })
})

describe('charLimitNote', () => {
  const cap = (limit: number | null, perComment = false) => ({ limit, perComment })

  it('says nothing while there is room, or on a venue with no character limit', () => {
    expect(charLimitNote(2000, cap(5000))).toBeNull()
    expect(charLimitNote(0, cap(0))).toBeNull()
    expect(charLimitNote(40_000, cap(null))).toBeNull()
  })

  it('says how many characters are left near the limit and how many over it', () => {
    expect(charLimitNote(4700, cap(5000))).toBe('300 characters left')
    expect(charLimitNote(5120, cap(5000))).toBe('120 characters over the limit')
  })

  it('counts comments, not an overrun, where the venue caps each comment', () => {
    expect(charLimitNote(4700, cap(5000, true))).toBeNull()
    expect(charLimitNote(12_000, cap(5000, true))).toBe(
      'Post it as 3 comments of up to 5,000 characters'
    )
  })
})
