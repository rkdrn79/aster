// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ClaudeTokenSavingSection } from './ClaudeTokenSavingSection'

vi.mock('./SearchableSetting', () => ({ SearchableSetting: ({ children }) => children }))
afterEach(cleanup)

/** `saved` as the settings file holds it, from any version. */
function longChats(saved: string): { choice: string; point: boolean } {
  render(
    <ClaudeTokenSavingSection
      settings={{ claudeTokenSaving: JSON.parse(saved) }}
      updateSettings={() => {}}
    />
  )
  const choice = screen.getByRole('combobox', { name: 'Long chats' }).textContent ?? ''
  const point = screen.queryByRole('combobox', { name: 'Act at' }) !== null
  cleanup()
  return { choice, point }
}

it('offers three Long chats choices, the old switch read as the summary', () => {
  // The switch was on by default, never a chosen fresh session.
  expect(longChats('{"handOffLongChats":true}')).toEqual({
    choice: 'Summarize and continue',
    point: true
  })
  expect(longChats('{"longChats":"handoff"}')).toEqual({
    choice: 'Continue in a fresh session',
    point: true
  })
  // Left to the agent, Aster has no point to act at.
  expect(longChats('{"handOffLongChats":false}')).toEqual({
    choice: 'Leave it to the agent',
    point: false
  })
})
