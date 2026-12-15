// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PhoneTabBar, phoneTabTitle } from './PhoneTabBar'

afterEach(cleanup)

describe('PhoneTabBar', () => {
  it('names the Inbox tab and its badge, in the tab bar and as the page title', () => {
    render(<PhoneTabBar needsYouCount={0} inboxCount={3} />)
    expect(screen.getByRole('button', { name: 'Inbox, 3 waiting for you' })).toBeTruthy()
    expect(phoneTabTitle('inbox')).toBe('Inbox')
    expect(phoneTabTitle('runs')).toBe('Runs')
  })
})
