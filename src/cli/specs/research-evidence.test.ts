import { describe, expect, it } from 'vitest'
import { normalizeCommandPositionals, parseArgs, specPaths, validateCommandAndFlags } from '../args'
import { HANDLER_COMMAND_KEYS } from '../dispatch'
import { formatCommandHelp } from '../help'
import { RESEARCH_STATE_COMMAND_SPECS } from './research-state'

function parse(argv: string[]) {
  const parsed = normalizeCommandPositionals(
    RESEARCH_STATE_COMMAND_SPECS,
    parseArgs(argv, RESEARCH_STATE_COMMAND_SPECS.flatMap(specPaths), RESEARCH_STATE_COMMAND_SPECS)
  )
  validateCommandAndFlags(RESEARCH_STATE_COMMAND_SPECS, parsed)
  return parsed
}

describe('research evidence command spec', () => {
  it('takes a Run or a claim as its one argument, with an optional project and JSON', () => {
    const run = parse(['research', 'evidence', 'lora-r16/seed-42', '--json'])
    expect(run.commandPath).toEqual(['research', 'evidence'])
    expect(run.flags.get('ref')).toBe('lora-r16/seed-42')
    const claim = parse(['research', 'evidence', 'claim:claim-3', '--project', '/work/paper'])
    expect(claim.flags.get('ref')).toBe('claim:claim-3')
    expect(claim.flags.get('project')).toBe('/work/paper')
    expect(HANDLER_COMMAND_KEYS.has('research evidence')).toBe(true)
  })

  it('says what the stages mean', () => {
    const spec = RESEARCH_STATE_COMMAND_SPECS.find(
      (entry) => entry.path.join(' ') === 'research evidence'
    )
    if (!spec) {
      throw new Error('research evidence has no command spec')
    }
    const help = formatCommandHelp(spec)
    expect(help).toContain('research evidence <ref>')
    expect(help).toContain('planned, launched, running, reported, measured, verified')
    expect(help).toContain('proposed, linked, supported, audited')
    expect(help).toContain('captured it itself')
  })
})
