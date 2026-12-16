// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { nativeChatTableToMarkdown, nativeChatTableToTsv } from './native-chat-table-copy'

function table(html: string): HTMLTableElement {
  const host = document.createElement('div')
  host.innerHTML = html
  return host.querySelector('table')!
}

const RESULTS = table(`<table>
  <thead><tr><th>Run</th><th align="right">acc</th><th>Note</th></tr></thead>
  <tbody>
    <tr><td>Base</td><td align="right">80.0%</td><td>a | b</td></tr>
    <tr><td>Cand  seed 2</td><td align="right">82.9%</td><td></td></tr>
  </tbody>
</table>`)

describe('native chat table copy', () => {
  it('copies cells tab-separated, one line per row, for a spreadsheet', () => {
    expect(nativeChatTableToTsv(RESULTS)).toBe(
      'Run\tacc\tNote\nBase\t80.0%\ta | b\nCand seed 2\t82.9%\t'
    )
  })

  it('copies a GFM table with its column alignment and escaped pipes', () => {
    expect(nativeChatTableToMarkdown(RESULTS)).toBe(
      [
        '| Run | acc | Note |',
        '| --- | ---: | --- |',
        '| Base | 80.0% | a \\| b |',
        '| Cand seed 2 | 82.9% |  |'
      ].join('\n')
    )
  })
})
