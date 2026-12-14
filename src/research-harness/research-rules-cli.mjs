import { HarnessError } from './research-harness-error.mjs'
import { checkRules } from './research-rules-backstop.mjs'

function eventFromOptions(options) {
  const command = options['--command']
  const file = options['--path']
  if (Boolean(command) === Boolean(file)) {
    throw new HarnessError('usage', 'rules check takes exactly one of --command or --path')
  }
  return command
    ? { when: 'run', command }
    : {
        when: 'write',
        path: file,
        ...(options['--content'] ? { content: options['--content'] } : {})
      }
}

export const commands = {
  'rules check': {
    spec: { values: ['--command', '--path', '--content'] },
    run: ({ options }) => checkRules(eventFromOptions(options)),
    failed: (result) => result.verdict === 'deny'
  }
}

export const textOutput = {
  'rules check': (result) =>
    result.matches.length
      ? [`Verdict: ${result.verdict}`, ...result.matches.map((match) => match.text)].join('\n')
      : 'Verdict: allow (no rule matches)'
}

export const usage = `
Agent rules (the same rules the hooks enforce; for agents that run without hooks)
  rules check (--command TEXT | --path FILE [--content TEXT])
                                         Say whether a shell command, or a write of FILE with
                                         that text, breaks a rule, and what to do instead.
                                         Exit 1 on a deny verdict. run exec, writing check and
                                         verify --paper run the same check themselves
                                         (ASTER_RULES_BACKSTOP=0 turns that off)
`
