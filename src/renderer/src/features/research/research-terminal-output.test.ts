import { describe, expect, it } from 'vitest'
import {
  steppedTerminalFontSize,
  terminalOutputFileName,
  terminalOutputText
} from './research-terminal-output'

function terminalOf(
  lines: { text: string; wrapped?: boolean }[]
): Parameters<typeof terminalOutputText>[0] {
  return {
    buffer: {
      active: {
        length: lines.length,
        getLine: (index: number) => {
          const line = lines[index]
          return line
            ? { isWrapped: line.wrapped === true, translateToString: () => line.text }
            : undefined
        }
      }
    }
  }
}

describe('terminalOutputText', () => {
  it('joins wrapped rows and drops the empty rows under the cursor', () => {
    const text = terminalOutputText(
      terminalOf([
        { text: '$ python train.py' },
        { text: 'a very long line that the termi' },
        { text: 'nal wrapped', wrapped: true },
        { text: '' },
        { text: '$ ' },
        { text: '' },
        { text: '' }
      ])
    )
    expect(text).toBe('$ python train.py\na very long line that the terminal wrapped\n\n$ \n')
  })

  it('is empty for an empty terminal', () => {
    expect(terminalOutputText(terminalOf([{ text: '' }, { text: '' }]))).toBe('')
  })
})

describe('terminalOutputFileName', () => {
  it('keeps the name readable and safe', () => {
    expect(terminalOutputFileName('Terminal 2')).toBe('Terminal-2-output.txt')
    expect(terminalOutputFileName('train / seed:3?')).toBe('train-seed-3-output.txt')
    expect(terminalOutputFileName('  ')).toBe('terminal-output.txt')
  })
})

describe('steppedTerminalFontSize', () => {
  it('steps by one inside the range and resets to the setting', () => {
    expect(steppedTerminalFontSize(14, 'in', 14)).toBe(15)
    expect(steppedTerminalFontSize(14, 'out', 14)).toBe(13)
    expect(steppedTerminalFontSize(32, 'in', 14)).toBe(32)
    expect(steppedTerminalFontSize(8, 'out', 14)).toBe(8)
    expect(steppedTerminalFontSize(20, 'reset', 14)).toBe(14)
  })
})
