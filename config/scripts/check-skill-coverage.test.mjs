import { describe, expect, it } from 'vitest'
import {
  coverage,
  identifiersOf,
  parseArguments,
  sections,
  splitSections,
  units,
  words
} from './check-skill-coverage.mjs'

const OLD = [
  '## Writing',
  '',
  'Never invent a number: every result traces to a claim, a table or a data file in the project.',
  '',
  '## Rebuttal',
  '',
  'Only the person marks a reply Ready, and the harness refuses the agent that tries it.'
].join('\n')

describe('check-skill-coverage', () => {
  it('splits a guide into level-2 sections', () => {
    const parts = sections(OLD)
    expect([...parts.keys()]).toEqual(['', 'Writing', 'Rebuttal'])
    expect(parts.get('Writing')).toContain('Never invent a number')
  })

  it('ignores short lines and stop words when it chooses what to check', () => {
    expect(
      units('Run it.\n\nNever invent a number: every result traces to a claim or a table.')
    ).toEqual(['Never invent a number: every result traces to a claim or a table.'])
    expect(words('The results of the claims')).toEqual(new Set(['result', 'claim']))
  })

  it('finds a reworded sentence in one file and reports one that moved nowhere', () => {
    const index = [
      {
        file: 'aster-writing/references/citations-and-numbers.md',
        windows: [
          {
            unit: 'Every result number traces to a recorded claim, a table, or a data file.',
            words: words('Every result number traces to a recorded claim, a table, or a data file.')
          }
        ]
      }
    ]
    expect(
      coverage(
        'Never invent a number: every result traces to a claim, a table or a data file.',
        index
      )
    ).toMatchObject({ file: 'aster-writing/references/citations-and-numbers.md' })
    expect(
      coverage('Only the person marks a reply Ready, and the harness refuses it.', index).score
    ).toBeLessThan(0.6)
  })

  it('needs an old text and a skill', () => {
    expect(() => parseArguments(['--skill', 'aster-writing'])).toThrow(/Usage/)
    expect(parseArguments(['--old', 'HEAD:a.md#Writing', '--skill', 'aster-writing'])).toEqual({
      old: ['HEAD:a.md#Writing'],
      skill: ['aster-writing'],
      json: false
    })
  })

  it('lists the backticked commands, flags and file names of an old section', () => {
    const found = identifiersOf(
      'Run `run exec --server my-box` then read `slurm-123.out`.\n\n```sh\nclaim audit --json\n```\nPlain words like run exec are not code.'
    )
    expect(found).toEqual(
      new Set(['run exec', '--server', 'my-box', 'slurm-123.out', 'claim audit', '--json'])
    )
  })

  it('cuts an old text at level-2 headings and names the text before the first one (top)', () => {
    const parts = splitSections('Intro line.\n\n## Launch every run through `run exec`\n\nBody.\n')
    expect(parts.map((part) => part.heading)).toEqual([
      '(top)',
      'Launch every run through `run exec`'
    ])
    expect([...sections('## A `b`\n\ntext').keys()]).toEqual(['', 'A b'])
  })

  it('needs no --old or --skill for the identifier check, which has a built-in list', () => {
    expect(parseArguments(['--identifiers'])).toMatchObject({
      identifiers: true,
      old: [],
      skill: []
    })
  })
})
