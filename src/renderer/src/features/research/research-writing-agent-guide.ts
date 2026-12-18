// The lines every Writing agent prompt shares: where to read the guide and the rules that keep a
// draft honest. Pure strings, so the writing benchmark can import the app's prompts with tsx.

export { WRITING_GUIDE_LINE } from '../../../../shared/research/worker-prompts/writing-guide-line'

/**
 * Never invent: numbers, citations and attributions come from the project or the person. Numbers
 * come from claims first, then the manuscript and the project's data: in the writing bench, a
 * claims-only rule left 34 `\todo`s for numbers the manuscript already held.
 */
export const WRITING_HONESTY_LINE =
  "Never invent. Take each result number from, in order: a recorded claim (`node H/cli.mjs claim list`), the manuscript's own tables, figure captions or other sections, or a project data file (`data/`, results CSV or JSON). Copy it as printed there and name the source in a LaTeX comment (`% source: tab:main`); record a number from a Run with `claim add`, and for the others suggest a claim in your hand-off instead of holding the number back. Leave `\\todo{evidence: ...}` only when none of these has it. Cite only keys that `node H/cli.mjs writing bib` lists; when a source is needed but unknown, write `\\cite{TODO:what-it-must-support}`. Never credit the person's method, or a part of it, to a published paper you recognise: ask which parts are theirs and which are borrowed."

/**
 * What the writing bench found inside full manuscripts: claims beyond the evidence, padding past
 * the slot, invented details, run-in labels and lists. Every drafting prompt carries it.
 */
export const WRITING_SHAPE_LINE =
  'Ground and size every draft. Each fact traces to a source you can name (the code, a Run or claim, my notes, the manuscript, a data file, a cited paper); add nothing none of them contains, and never reuse wording from a published paper you recognise. Claim only what the evidence shows: counts instead of sweeps ("on 14 of 16 tasks", not "on every task"), scoped superlatives, each benefit tied to the table or figure that tests it, causes hedged. A fact taken from another section stays identical to it and points there (\\cref{tab:main}). Results stay in the experiments: the method says what and why and points forward. Set a length budget before drafting (the text you replace within 15%, else the guide\'s published sizes: abstract about 170 words, results paragraphs 60-100) and keep to it. Paper prose only: no bold run-in label on every paragraph, no bullet lists, no markdown.'

/** How the person asks to check an outline first, in the words the agent should recognise. */
const CHECK_FIRST_PHRASES =
  '"check with me first", "outline first", "show me the skeleton", "확인받고 작성해", "뼈대 먼저 보여줘", "구조 먼저 잡아줘"'

/** The outline flow, once it runs: save with `--review`, show, stop, then the person's yes. */
function outlineFlow(section: string): string {
  return `save its five lines with \`node H/cli.mjs writing skeleton set --section ${section} --review --file -\` (one \`KEY: text\` line each), show them in the chat and stop. A yes from me in the chat ("좋아", "ㅇㅇ", "진행", "go ahead") or my confirmation on the Writing page lets you draft; for a yes in the chat first run \`writing skeleton confirm --section ${section} --in-chat "<my words>"\`, never without my words. A change request: \`set --review\` again, show it, stop.`
}

/**
 * What the Writing agent does about the five-line skeleton. By default it drafts right away and
 * keeps its plan to itself; only a request to check first (or the Settings switch) makes it show
 * the outline and wait.
 */
export function skeletonGateLine(section: string, outlineCheck = false): string {
  const read = `\`node H/cli.mjs writing skeleton get --section ${section}\``
  const evidence =
    'Keep evidence that no claim, manuscript table or data file holds as visible placeholders.'
  if (outlineCheck) {
    return `Settings ask you to check the outline with me before every draft. Read ${read}: a confirmed skeleton is the plan, so draft from it. Otherwise ${outlineFlow(section)} Draft from an unconfirmed outline only when I tell you to write anyway. ${evidence}`
  }
  return `Draft the section directly; do not ask me to confirm an outline first. Plan its five lines (GAP, WHY-NOT, INSIGHT, APPROACH, EVIDENCE) yourself, and follow a confirmed skeleton if ${read} shows one. ${evidence} Only when I ask to check first (${CHECK_FIRST_PHRASES}), ${outlineFlow(section)}`
}

/** One line for a typed message: what to do about the outline for any section drafted. */
export function outlineGuideLine(outlineCheck = false): string {
  return outlineCheck
    ? "Settings ask you to check the outline with me before every draft: for a request that drafts a section (method, introduction, experiments, abstract, related work), follow the guide's outline flow (skeleton set --review, show it, stop for my yes) before you draft."
    : `Draft a section right away; do not ask me to confirm an outline first. When I ask to check first (${CHECK_FIRST_PHRASES}), follow the guide's outline flow for that section: skeleton set --review, show it in the chat, stop until I say yes.`
}

/** After every draft: the lint, the self-critique, and a short hand-off. */
export function checkLoopLine(texPath: string, section: string | null): string {
  const target = `--file ${JSON.stringify(texPath)}${section ? ` --section ${section}` : ''}`
  return `After writing, run \`node H/cli.mjs writing check ${target}\`, fix every ERROR and the warnings you agree with, then score the guide's self-critique rubric and fix what fails, at most 2 revise rounds. End with a short hand-off: what you wrote, the open placeholders (citations, evidence, figures) as a checklist, and the check counts before and after.`
}

/** Section names as the person reads them. */
export const WRITING_SECTION_NAMES: Record<string, string> = {
  intro: 'introduction',
  method: 'method',
  experiments: 'experiments',
  abstract: 'abstract',
  related: 'related work'
}

export function writingSectionName(section: string): string {
  return WRITING_SECTION_NAMES[section] ?? section
}
