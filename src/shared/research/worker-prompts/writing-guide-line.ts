import { RESEARCH_SKILLS, skillFallbackLine } from './skill-pointers'

/** The Writing skill, loaded by the call that opens a Writing job; the CLI copy is the fallback. */
export const WRITING_GUIDE_LINE = `${skillFallbackLine(RESEARCH_SKILLS.writing)} The skill's Route table names one reference per section and job (for example \`intro\`, \`method\`, \`self-critique\`); read the ones you need before drafting, each prints with \`aster skills get aster-writing --reference <topic>\`. Run \`aster research harness-path\` for H (the folder of the \`cli.mjs\` it prints); \`node H/cli.mjs writing\` lists the writing commands.`
