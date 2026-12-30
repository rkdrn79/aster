import { describe, expect, it } from 'vitest'
import {
  claudeTokenSavingEnv,
  claudeTokenSavingLaunchEnv,
  DEFAULT_CLAUDE_TOKEN_SAVING,
  normalizeClaudeTokenSaving
} from './claude-token-saving'
import { SettingsUpdate } from './rpc-contract/client-settings-params'

describe('claude token saving', () => {
  it('maps the defaults to the env Claude reads', () => {
    expect(claudeTokenSavingEnv(DEFAULT_CLAUDE_TOKEN_SAVING)).toEqual({
      CLAUDE_CODE_AUTO_COMPACT_WINDOW: '300000',
      CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet',
      BASH_MAX_OUTPUT_LENGTH: '15000',
      ASTER_POLL_GUARD: '1',
      ASTER_AGENT_HOOKS: 'compaction,trim,reread,loop,hints,rules'
    })
  })

  it('sets nothing Claude decides itself, but always states the poll guard', () => {
    expect(
      claudeTokenSavingEnv({
        autoCompactWindow: 'off',
        subagentModel: 'same',
        commandOutputCap: 'default',
        blockJobPolling: false
      })
    ).toEqual({
      ASTER_POLL_GUARD: '0',
      ASTER_AGENT_HOOKS: 'compaction,trim,reread,loop,hints,rules'
    })
    expect(
      claudeTokenSavingEnv({ ...DEFAULT_CLAUDE_TOKEN_SAVING, autoCompactWindow: '500k' })
    ).toMatchObject({ CLAUDE_CODE_AUTO_COMPACT_WINDOW: '500000' })
    expect(
      claudeTokenSavingEnv({ ...DEFAULT_CLAUDE_TOKEN_SAVING, subagentModel: 'haiku' })
    ).toMatchObject({ CLAUDE_CODE_SUBAGENT_MODEL: 'haiku' })
  })

  it('always states which agent hook families are on, an empty list when none', () => {
    const agentHooks = { ...DEFAULT_CLAUDE_TOKEN_SAVING.agentHooks, trim: false, rules: false }
    expect(claudeTokenSavingEnv({ ...DEFAULT_CLAUDE_TOKEN_SAVING, agentHooks })).toMatchObject({
      ASTER_AGENT_HOOKS: 'compaction,reread,loop,hints'
    })
    const allOff = Object.fromEntries(
      Object.keys(DEFAULT_CLAUDE_TOKEN_SAVING.agentHooks).map((family) => [family, false])
    )
    expect(
      claudeTokenSavingEnv({ ...DEFAULT_CLAUDE_TOKEN_SAVING, agentHooks: allOff })
    ).toMatchObject({ ASTER_AGENT_HOOKS: '' })
    expect(
      normalizeClaudeTokenSaving({ agentHooks: { loop: false, bogus: false, hints: 'no' } })
        .agentHooks
    ).toEqual({ ...DEFAULT_CLAUDE_TOKEN_SAVING.agentHooks, loop: false })
  })

  it('lets Model by work choose the subagent model, over the Token saving choice', () => {
    const byWork = { ...DEFAULT_CLAUDE_TOKEN_SAVING, subagentModelByWork: 'opus' }
    expect(claudeTokenSavingEnv(byWork)).toMatchObject({ CLAUDE_CODE_SUBAGENT_MODEL: 'opus' })
    expect(claudeTokenSavingEnv({ ...byWork, subagentModel: 'same' })).toMatchObject({
      CLAUDE_CODE_SUBAGENT_MODEL: 'opus'
    })
    // Off by default: nothing changes until the person turns it on.
    expect(DEFAULT_CLAUDE_TOKEN_SAVING).not.toHaveProperty('subagentModelByWork')
    expect(normalizeClaudeTokenSaving({ subagentModelByWork: 'not a model!' })).toEqual(
      DEFAULT_CLAUDE_TOKEN_SAVING
    )
    expect(normalizeClaudeTokenSaving(byWork)).toEqual(byWork)
  })

  it('reads a missing, partial or future value field by field', () => {
    expect(normalizeClaudeTokenSaving(undefined)).toEqual(DEFAULT_CLAUDE_TOKEN_SAVING)
    expect(
      normalizeClaudeTokenSaving({ autoCompactWindow: '2M', blockJobPolling: false, extra: 1 })
    ).toEqual({ ...DEFAULT_CLAUDE_TOKEN_SAVING, blockJobPolling: false })
  })

  it("leaves a name the launch's own env sets to that env", () => {
    expect(
      claudeTokenSavingLaunchEnv(DEFAULT_CLAUDE_TOKEN_SAVING, { BASH_MAX_OUTPUT_LENGTH: '50000' })
    ).not.toHaveProperty('BASH_MAX_OUTPUT_LENGTH')
  })

  it('turns the old Hand off switch into the Long chats choice', () => {
    // On was the default, never a choice of a fresh session: it becomes the summary.
    for (const saved of [{}, { handOffLongChats: true }, { longChats: 'later' }]) {
      expect(normalizeClaudeTokenSaving(saved)).toMatchObject({
        longChats: 'compact',
        handOffLongChats: false
      })
    }
    expect(normalizeClaudeTokenSaving({ handOffLongChats: false, handOffAt: '80' })).toMatchObject({
      longChats: 'agent',
      handOffLongChats: false,
      handOffAt: '80'
    })
    // A saved choice wins over the switch, which always follows it for older servers.
    expect(
      normalizeClaudeTokenSaving({ longChats: 'handoff', handOffLongChats: false })
    ).toMatchObject({ longChats: 'handoff', handOffLongChats: true })
    expect(
      normalizeClaudeTokenSaving({ longChats: 'agent', handOffLongChats: true })
    ).toMatchObject({ longChats: 'agent', handOffLongChats: false })
    expect(DEFAULT_CLAUDE_TOKEN_SAVING).toMatchObject({ longChats: 'compact', handOffAt: '78' })
  })

  it('travels in a settings.update push, normalized', () => {
    expect(
      SettingsUpdate.parse({ claudeTokenSaving: { subagentModel: 'haiku', bogus: true } })
    ).toEqual({ claudeTokenSaving: { ...DEFAULT_CLAUDE_TOKEN_SAVING, subagentModel: 'haiku' } })
    // A server reads the desktop's choice, and an older one the switch beside it.
    expect(
      SettingsUpdate.parse({ claudeTokenSaving: { longChats: 'handoff' } }).claudeTokenSaving
    ).toMatchObject({ longChats: 'handoff', handOffLongChats: true })
  })
})
