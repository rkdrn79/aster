import { describe, expect, it } from 'vitest'
import { ASTER_SKILLS_DELIVERY_CAPABILITY } from '../../../../shared/skill-install-capability'
import {
  hostTakesAsterSkillCalls,
  withResearchChatSkill,
  withResearchSkill,
  type ResearchSkillHostDeps
} from './research-skill-invocation'

function deps(options: {
  capabilities?: Record<string, readonly string[]>
  cached?: Record<string, boolean>
  chats?: Record<string, { agent: string | null; hostId: string | null }>
}): ResearchSkillHostDeps {
  return {
    cachedCapability: (environmentId) => options.cached?.[environmentId] ?? null,
    runtimeStatus: (environmentId) => {
      const capabilities = options.capabilities?.[environmentId]
      return capabilities ? { status: { capabilities } } : undefined
    },
    chat: (workspaceId, sessionId) => options.chats?.[`${workspaceId}/${sessionId}`] ?? null
  }
}

const prompt = 'Draw the method section as a diagram.'

describe('research skill invocation', () => {
  it('opens a prompt for this computer with the agent form of the call', () => {
    const none = deps({})
    expect(
      withResearchSkill(prompt, { hostId: 'local', agent: 'claude', skill: 'aster-figures' }, none)
    ).toBe(`/aster-figures ${prompt}`)
    expect(
      withResearchSkill(prompt, { hostId: 'local', agent: 'codex', skill: 'aster-figures' }, none)
    ).toBe(`$aster-figures ${prompt}`)
    expect(
      withResearchSkill(prompt, { hostId: 'local', agent: 'aider', skill: 'aster-figures' }, none)
    ).toBe(prompt)
  })

  it('calls a skill on a paired host only once it has said it installs them', () => {
    const target = { hostId: 'runtime:gpu', agent: 'claude', skill: 'aster-writing' } as const
    expect(withResearchSkill(prompt, target, deps({}))).toBe(prompt)
    expect(
      withResearchSkill(prompt, target, deps({ capabilities: { gpu: ['skills.install.v1'] } }))
    ).toBe(prompt)
    expect(
      withResearchSkill(
        prompt,
        target,
        deps({ capabilities: { gpu: [ASTER_SKILLS_DELIVERY_CAPABILITY] } })
      )
    ).toBe(`/aster-writing ${prompt}`)
    expect(withResearchSkill(prompt, target, deps({ cached: { gpu: true } }))).toBe(
      `/aster-writing ${prompt}`
    )
  })

  it('never calls a skill on an SSH or unknown host', () => {
    const all = deps({ cached: { alpha: true } })
    expect(hostTakesAsterSkillCalls('ssh:alpha', all)).toBe(false)
    expect(hostTakesAsterSkillCalls('', all)).toBe(false)
  })

  it('leaves a message that already opens with a call, and an empty one, as it is', () => {
    const none = deps({})
    const target = { hostId: 'local', agent: 'claude', skill: 'aster-figures' } as const
    expect(withResearchSkill('/compact', target, none)).toBe('/compact')
    expect(withResearchSkill('$aster-core go', target, none)).toBe('$aster-core go')
    expect(withResearchSkill('  ', target, none)).toBe('  ')
  })

  it('reads an open chat’s agent and host from its tab for a follow-up', () => {
    const chats = deps({
      chats: {
        'ws/codex-chat': { agent: 'codex', hostId: 'local' },
        'ws/ssh-chat': { agent: 'claude', hostId: 'ssh:alpha' }
      }
    })
    const skill = 'aster-rebuttal'
    expect(
      withResearchChatSkill(prompt, { workspaceId: 'ws', sessionId: 'codex-chat', skill }, chats)
    ).toBe(`$aster-rebuttal ${prompt}`)
    expect(
      withResearchChatSkill(prompt, { workspaceId: 'ws', sessionId: 'ssh-chat', skill }, chats)
    ).toBe(prompt)
    expect(
      withResearchChatSkill(prompt, { workspaceId: 'ws', sessionId: 'gone', skill }, chats)
    ).toBe(prompt)
    expect(
      withResearchChatSkill(prompt, { workspaceId: 'ws', sessionId: 'codex-chat' }, chats)
    ).toBe(prompt)
  })
})
