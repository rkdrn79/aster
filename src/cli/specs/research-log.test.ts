import { describe, expect, it } from 'vitest'
import { normalizeCommandPositionals, parseArgs, specPaths, validateCommandAndFlags } from '../args'
import { HANDLER_COMMAND_KEYS } from '../dispatch'
import { formatCommandHelp } from '../help'
import { RESEARCH_LOG_COMMAND_SPECS } from './research-log'

function parse(argv: string[]) {
  const parsed = normalizeCommandPositionals(
    RESEARCH_LOG_COMMAND_SPECS,
    parseArgs(argv, RESEARCH_LOG_COMMAND_SPECS.flatMap(specPaths), RESEARCH_LOG_COMMAND_SPECS)
  )
  validateCommandAndFlags(RESEARCH_LOG_COMMAND_SPECS, parsed)
  return parsed
}

describe('research log command specs', () => {
  it('reads one Run log with a tail, a regex, and JSON', () => {
    const parsed = parse([
      'research',
      'log',
      'show',
      '--run',
      'lora-r16/seed-42',
      '--tail',
      '50',
      '--grep',
      'CUDA|Traceback',
      '--json'
    ])
    expect(parsed.commandPath).toEqual(['research', 'log', 'show'])
    expect(parsed.flags.get('run')).toBe('lora-r16/seed-42')
    expect(parsed.flags.get('tail')).toBe('50')
    expect(parsed.flags.get('grep')).toBe('CUDA|Traceback')
    expect(HANDLER_COMMAND_KEYS.has('research log show')).toBe(true)
  })

  it('searches a project for a query given as the positional argument', () => {
    const parsed = parse([
      'research',
      'log',
      'search',
      'out of memory',
      '--project',
      '/work/paper',
      '--limit',
      '5'
    ])
    expect(parsed.commandPath).toEqual(['research', 'log', 'search'])
    expect(parsed.flags.get('query')).toBe('out of memory')
    expect(parsed.flags.get('project')).toBe('/work/paper')
    expect(parsed.flags.get('limit')).toBe('5')
    expect(HANDLER_COMMAND_KEYS.has('research log search')).toBe(true)
  })

  it('refuses a flag the commands do not take', () => {
    expect(() => parse(['research', 'log', 'show', '--run', 'a/b', '--server', 'x'])).toThrow()
    expect(() => parse(['research', 'log', 'search', 'q', '--regex'])).toThrow()
  })

  it('tells an agent what it gets back and that it is capped', () => {
    const [show, search] = RESEARCH_LOG_COMMAND_SPECS
    const showHelp = formatCommandHelp(show)
    expect(showHelp).toContain('--run <experiment>/<run-id>')
    expect(showHelp).toContain('excerpts only')
    expect(showHelp).toContain('capped at 12 KB')
    expect(showHelp).toContain('the last 20 stderr lines when it failed')
    const searchHelp = formatCommandHelp(search)
    expect(searchHelp).toContain('wrap it in slashes for a regular expression')
    expect(searchHelp).toContain('at most --limit excerpts (default 10, at most 50)')
  })
})
