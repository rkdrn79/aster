/**
 * The one line that ends a harness command's text output, pointing at the skill whose rules
 * apply to it, and at the reference that covers this command when one does. `skills get` prints
 * the version that matches this CLI on any host, so the pointer works where no skill folder is
 * installed. Reference names belong to the skill content (src/research-harness/skills).
 */
const POINTED_COMMANDS = new Map([
  ...['run exec', 'new-run'].map((name) => [name, ['aster-runs', 'launch-with-run-exec']]),
  ...['run finish', 'run digest'].map((name) => [name, ['aster-runs', 'when-a-run-ends']]),
  ...['claim add', 'claim scan', 'claim audit', 'rules check'].map((name) => [
    name,
    ['aster-core']
  ]),
  ['verify', ['aster-review']],
  ...['preflight', 'check', 'plan new', 'plan check', 'plan submit', 'proposal add'].map((name) => [
    name,
    ['aster-experiment-design']
  ]),
  ...['writing check', 'writing outline'].map((name) => [name, ['aster-writing']]),
  ...['figures new', 'figures run', 'figures check', 'figures publish'].map((name) => [
    name,
    ['aster-figures']
  ]),
  ...['rebuttal new', 'rebuttal response', 'rebuttal paper'].map((name) => [
    name,
    ['aster-rebuttal']
  ])
])

export function rulesPointerLine(commandName) {
  const target = POINTED_COMMANDS.get(commandName)
  if (!target) {
    return null
  }
  const [skill, reference] = target
  return reference
    ? `Rules: aster skills get ${skill} --reference ${reference}`
    : `Rules: aster skills get ${skill}`
}
