// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { NativeChatMarkdownTable } from './NativeChatMarkdownTable'

afterEach(cleanup)

describe('NativeChatMarkdownTable', () => {
  it('hangs the copy button above the table so it never covers a header cell', () => {
    const { container } = render(
      <NativeChatMarkdownTable>
        <thead>
          <tr>
            <th>Run</th>
            <th>Evaluation</th>
          </tr>
        </thead>
      </NativeChatMarkdownTable>
    )
    const wrapper = container.querySelector('[data-native-chat-table]')
    const tableBox = container.querySelector('table')?.parentElement
    const copy = screen.getByRole('button', { name: 'Copy table as TSV' })
    const strip = copy.parentElement
    expect(strip?.className).toContain('-top-6')
    expect(strip?.className).not.toMatch(/(^|\s)top-1(\s|$)/)
    // Outside the box that holds (and scrolls) the table, so no cell is under it.
    expect(tableBox?.contains(copy)).toBe(false)
    expect(wrapper?.className).toContain('mt-6')
  })
})
