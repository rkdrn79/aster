/** A drawn markdown table as rows of cell text, header row first. */
function tableRows(table: HTMLTableElement): { cells: string[]; header: boolean }[] {
  return [...table.rows].map((row) => ({
    cells: [...row.cells].map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()),
    header:
      row.parentElement?.tagName === 'THEAD' ||
      [...row.cells].every((cell) => cell.tagName === 'TH')
  }))
}

function cellAlignment(cell: HTMLTableCellElement | undefined): 'left' | 'right' | 'center' | null {
  const align = (cell?.getAttribute('align') ?? cell?.style.textAlign ?? '').toLowerCase()
  return align === 'left' || align === 'right' || align === 'center' ? align : null
}

/** Tab-separated, one line per row: pastes as cells into a spreadsheet. */
export function nativeChatTableToTsv(table: HTMLTableElement): string {
  return tableRows(table)
    .map(({ cells }) => cells.map((cell) => cell.replace(/\t/g, ' ')).join('\t'))
    .join('\n')
}

/** A GFM table with the drawn column alignments, for notes and other chats. */
export function nativeChatTableToMarkdown(table: HTMLTableElement): string {
  const rows = tableRows(table)
  if (rows.length === 0) {
    return ''
  }
  const width = Math.max(...rows.map((row) => row.cells.length))
  const pad = (cells: string[]): string[] =>
    Array.from({ length: width }, (_, index) => (cells[index] ?? '').replace(/\|/g, '\\|'))
  const line = (cells: string[]): string => `| ${pad(cells).join(' | ')} |`
  // GFM always draws a header row; a table without one keeps its first row on top.
  const headerIndex = Math.max(
    0,
    rows.findIndex((row) => row.header)
  )
  const header = rows[headerIndex]
  const body = rows.filter((_, index) => index !== headerIndex)
  const firstBodyRow = table.querySelector<HTMLTableRowElement>('tbody > tr') ?? table.rows[1]
  const rule = Array.from({ length: width }, (_, index) => {
    switch (cellAlignment(firstBodyRow?.cells[index])) {
      case 'right':
        return '---:'
      case 'center':
        return ':---:'
      case 'left':
        return ':---'
      case null:
        return '---'
    }
  })
  return [
    line(header.cells),
    `| ${rule.join(' | ')} |`,
    ...body.map((row) => line(row.cells))
  ].join('\n')
}
