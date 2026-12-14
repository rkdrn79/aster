import { createHash } from 'node:crypto'
import type { BundledSkillGuide } from '../../cli/bundled-skill-guides'
import {
  ASTER_OPTIONAL_SKILLS,
  ASTER_SKILL_NAME,
  type AsterOptionalSkill
} from '../../shared/aster-skill-catalog'

/** The two skill folders Aster fills: Claude Code's, and the one Codex, Gemini and Pi share. */
export type AsterSkillRootKind = 'claude' | 'agents'

export type AsterSkillFile = { path: string; content: string }

export type AsterSkillPackage = { name: string; files: AsterSkillFile[] }

/** Everything one install writes into one kind of root, with a digest that names that content. */
export type AsterSkillRootPayload = { packages: AsterSkillPackage[]; digest: string }

export type AsterSkillPayload = Record<AsterSkillRootKind, AsterSkillRootPayload> & {
  /** Every name Aster ever installed under, so an old copy can be recognised and removed. */
  knownNames: ReadonlySet<string>
}

function digestOf(packages: readonly AsterSkillPackage[]): string {
  const hash = createHash('sha256')
  for (const pkg of packages) {
    for (const file of pkg.files) {
      hash.update(`${pkg.name}/${file.path}\0${file.content}\0`)
    }
  }
  return hash.digest('hex').slice(0, 16)
}

function packageFor(guide: BundledSkillGuide, root: AsterSkillRootKind): AsterSkillPackage {
  const files: AsterSkillFile[] = [
    { path: 'SKILL.md', content: root === 'claude' ? guide.install.claude : guide.install.agents }
  ]
  if (root === 'agents') {
    files.push({ path: 'agents/openai.yaml', content: guide.install.openaiYaml })
  }
  if (guide.install.withReferences) {
    for (const reference of guide.references) {
      files.push({ path: `references/${reference.name}.md`, content: reference.markdown })
    }
  }
  return { name: guide.name, files }
}

/**
 * What this app version installs: every bundled guide but the optional ones the person did not
 * switch on, per root. Retired topics are not guides, so they never install.
 */
export function buildAsterSkillPayload(
  guides: readonly BundledSkillGuide[],
  optionalOn: readonly AsterOptionalSkill[],
  retiredNames: readonly string[] = []
): AsterSkillPayload {
  const enabled = new Set<string>(optionalOn)
  const optional = new Set<string>(ASTER_OPTIONAL_SKILLS)
  const installed = guides.filter(
    (guide) =>
      ASTER_SKILL_NAME.test(guide.name) && (!optional.has(guide.name) || enabled.has(guide.name))
  )
  const claude = installed.map((guide) => packageFor(guide, 'claude'))
  const agents = installed.map((guide) => packageFor(guide, 'agents'))
  return {
    claude: { packages: claude, digest: digestOf(claude) },
    agents: { packages: agents, digest: digestOf(agents) },
    knownNames: new Set([
      ...guides.map((guide) => guide.name),
      ...retiredNames.filter((name) => ASTER_SKILL_NAME.test(name))
    ])
  }
}
