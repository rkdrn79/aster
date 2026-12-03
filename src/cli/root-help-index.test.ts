import { describe, expect, it } from 'vitest'
import { formatRootHelp, ROOT_HELP_GROUPS } from './root-help-index'
import { COMMAND_SPECS } from './specs'

const visibleTopLevel = new Set(
  COMMAND_SPECS.filter((spec) => spec.hidden !== true).map((spec) => spec.path[0])
)

describe('root help index', () => {
  it('stays a short index an agent can read whole', () => {
    expect(formatRootHelp(COMMAND_SPECS).length).toBeLessThanOrEqual(4_000)
  })

  it('names only real commands and reaches every visible one', () => {
    const listed = ROOT_HELP_GROUPS.flatMap((group) => group.rows.flatMap(([names]) => names))
    expect(listed.filter((name) => !visibleTopLevel.has(name))).toEqual([])
    const help = formatRootHelp(COMMAND_SPECS)
    for (const name of visibleTopLevel) {
      expect(help).toMatch(new RegExp(`(^|[ ,])${name}([ ,]|$)`, 'm'))
    }
  })

  it('leaves each group to its own help', () => {
    const help = formatRootHelp(COMMAND_SPECS)
    expect(help).toContain('research           Run status, watches that wake you')
    expect(help).not.toContain('research watch')
    expect(help).not.toContain('orchestration worker-start')
  })
})
