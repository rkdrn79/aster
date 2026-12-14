import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import {
  buildAgentRootArtifacts,
  buildOpenAiYaml,
  isUserInvoked,
  withoutClaudeOnlyFrontmatter
} from './research-skill-projections.mjs'

const model =
  '---\nname: a\ndescription: "Use when x."\nmetadata:\n  display-name: A skill\n  short-description: Does x\n---\n\n# A\n'
const user = model.replace('description:', 'disable-model-invocation: true\ndescription:')

describe('research skill projections', () => {
  it('writes Codex implicit invocation from the Claude switch', () => {
    expect(isUserInvoked(user)).toBe(true)
    expect(parse(buildOpenAiYaml(model))).toEqual({
      interface: { display_name: 'A skill', short_description: 'Does x' },
      policy: { allow_implicit_invocation: true }
    })
    expect(parse(buildOpenAiYaml(user)).policy.allow_implicit_invocation).toBe(false)
  })

  it('keeps the Claude-only switch out of the .agents copy and the body byte-identical', () => {
    const stripped = withoutClaudeOnlyFrontmatter(user)
    expect(stripped).not.toContain('disable-model-invocation')
    expect(stripped.endsWith('\n\n# A\n')).toBe(true)
    expect(withoutClaudeOnlyFrontmatter(model)).toContain('name: a')
  })

  it('lays references under both roots and the Codex policy only under .agents', () => {
    const artifacts = buildAgentRootArtifacts('/out', [
      { name: 'a', markdown: user, references: [{ name: 'r', markdown: '# R\n' }] }
    ])
    expect(artifacts.map((artifact) => artifact.path.replace('/out/', '')).sort()).toEqual([
      '.agents/skills/a/SKILL.md',
      '.agents/skills/a/agents/openai.yaml',
      '.agents/skills/a/references/r.md',
      '.claude/skills/a/SKILL.md',
      '.claude/skills/a/references/r.md'
    ])
  })
})
