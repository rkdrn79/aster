// Every Aster skill and skill reference the research pages' prompts name, kept in one place so a
// renamed skill or reference changes here only. Pure strings: the writing benchmark imports the
// prompts that use them with tsx.

/** The skill each research job loads with its explicit call (see research-skill-invocation). */
export const RESEARCH_SKILLS = {
  core: 'aster-core',
  experimentDesign: 'aster-experiment-design',
  runs: 'aster-runs',
  analysis: 'aster-analysis',
  review: 'aster-review',
  writing: 'aster-writing',
  literature: 'aster-literature',
  rebuttal: 'aster-rebuttal',
  figures: 'aster-figures',
  loop: 'aster-research-loop',
  adopt: 'aster-research-adopt'
} as const

export type ResearchSkill = (typeof RESEARCH_SKILLS)[keyof typeof RESEARCH_SKILLS]

type SkillReference = { skill: ResearchSkill; reference: string; what: string }

/** The few references a prompt names by file; the rest the skill's Route table names itself. */
export const RESEARCH_SKILL_REFERENCES = {
  dataFigures: { skill: RESEARCH_SKILLS.figures, reference: 'data-figures', what: 'data figures' },
  experimentAgent: {
    skill: RESEARCH_SKILLS.core,
    reference: 'experiment-agent',
    what: 'Experiment agent'
  }
} as const satisfies Record<string, SkillReference>

/**
 * The one line a job prompt keeps about its skill: the explicit call at the top of the message
 * loads it, and this is the fallback for a host or agent where it did not.
 */
export function skillFallbackLine(skill: ResearchSkill): string {
  return `The ${skill} skill is loaded for this job; if it is not in this chat, read \`aster skills get ${skill}\` first.`
}

/** A reference by its Route entry: the file in the skill's folder, or the CLI copy of it. */
export function skillReferenceLine(entry: SkillReference): string {
  return `Its ${entry.what} reference is references/${entry.reference}.md in the ${entry.skill} skill folder (\`aster skills get ${entry.skill} --reference ${entry.reference}\` prints it).`
}
