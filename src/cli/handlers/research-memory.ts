import type { CommandHandler, HandlerContext } from '../dispatch'
import { getRepeatedStringFlag, getRequiredStringFlag } from '../flags'
import { runHarness, stringFlag } from './research-state'

// `--name=value`, so a value that starts with `--` still reaches the harness as a value.
function repeated(flags: HandlerContext['flags'], name: string): string[] {
  return getRepeatedStringFlag(flags, name).map((value) => `--${name}=${value}`)
}

function on(flags: HandlerContext['flags'], name: string): string[] {
  return flags.get(name) === true ? [`--${name}`] : []
}

function command(
  verb: string,
  build: (flags: HandlerContext['flags']) => string[]
): CommandHandler {
  return async ({ flags, cwd, json }) => {
    const args = [
      'memory',
      verb,
      ...build(flags),
      ...stringFlag(flags, 'project'),
      ...(json ? ['--json'] : [])
    ]
    process.exitCode = await runHarness(args, cwd, null)
  }
}

const withId = (flags: HandlerContext['flags']): string[] => [
  `--id=${getRequiredStringFlag(flags, 'id')}`
]
const person = (flags: HandlerContext['flags']): string[] => stringFlag(flags, 'user-said')

export const RESEARCH_MEMORY_HANDLERS: Record<string, CommandHandler> = {
  'research memory propose': command('propose', (flags) => [
    `--type=${getRequiredStringFlag(flags, 'type')}`,
    `--summary=${getRequiredStringFlag(flags, 'summary')}`,
    ...stringFlag(flags, 'scope'),
    ...stringFlag(flags, 'source'),
    ...stringFlag(flags, 'replaces'),
    ...repeated(flags, 'tag')
  ]),
  'research memory approve': command('approve', (flags) => [
    ...withId(flags),
    ...stringFlag(flags, 'note'),
    ...person(flags)
  ]),
  'research memory reject': command('reject', (flags) => [
    ...withId(flags),
    `--reason=${getRequiredStringFlag(flags, 'reason')}`,
    ...stringFlag(flags, 'note'),
    ...person(flags)
  ]),
  'research memory defer': command('defer', (flags) => [
    ...withId(flags),
    `--reason=${getRequiredStringFlag(flags, 'reason')}`,
    ...stringFlag(flags, 'note'),
    ...person(flags)
  ]),
  'research memory list': command('list', (flags) => [
    ...stringFlag(flags, 'state'),
    ...stringFlag(flags, 'type')
  ]),
  'research memory show': command('show', withId),
  'research memory recall': command('recall', (flags) => [
    ...stringFlag(flags, 'budget'),
    ...stringFlag(flags, 'query'),
    ...stringFlag(flags, 'experiment'),
    ...stringFlag(flags, 'limit'),
    ...repeated(flags, 'exclude'),
    ...on(flags, 'strong')
  ]),
  'research memory edit': command('edit', (flags) => [
    ...withId(flags),
    ...stringFlag(flags, 'summary'),
    ...repeated(flags, 'tag'),
    ...on(flags, 'pin'),
    ...on(flags, 'unpin'),
    ...on(flags, 'keep'),
    ...person(flags)
  ]),
  'research memory retire': command('retire', (flags) => [
    ...withId(flags),
    ...stringFlag(flags, 'reason'),
    ...person(flags)
  ]),
  'research memory sweep': command('sweep', () => [])
}
