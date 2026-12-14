import path from 'node:path'
import { scanUnbackedNumbers } from './research-claims.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { evaluateRules, levelRank, ruleNotice, shippedAgentRules } from './research-agent-rules.mjs'
import { shellQuotedCommand } from './research-run-exec.mjs'

const MAX_UNBACKED_SHOWN = 5

/**
 * The CLI backstop for agents that run without hooks: harness commands that launch work or touch
 * the paper's numbers re-check the shipped agent rules. A warn rule prints a notice and goes on;
 * a deny rule refuses. ASTER_RULES_BACKSTOP=0 turns it off.
 */
export function backstopEnabled(env = process.env) {
  return env.ASTER_RULES_BACKSTOP !== '0'
}

function noticeOf(rule, event, detail = null) {
  return {
    id: rule.id,
    level: rule.level,
    message: rule.message,
    fix: rule.fix,
    ...(detail ? { detail } : {}),
    text: [ruleNotice(rule, event), detail].filter(Boolean).join('\n')
  }
}

/**
 * Rules a `run exec` launch is subject to: its command line (so the sanctioned path is judged
 * the way a hook judges it) and the folder it runs in as a place it may write. Throws
 * `rule_denied` for a deny rule; returns the warn notices.
 */
export function checkRunExecRules({ experiment, argv, cwd }, { rules = shippedAgentRules() } = {}) {
  const events = [
    {
      when: 'run',
      command: `run exec --experiment ${experiment ?? '<slug>'} -- ${shellQuotedCommand(argv)}`
    },
    { when: 'write', path: `${path.resolve(cwd).split(path.sep).join('/')}/` }
  ]
  const hits = events.flatMap((event) =>
    evaluateRules(rules, event, { minLevel: 'warn' }).map((rule) => ({ rule, event }))
  )
  const denied = hits.filter(({ rule }) => rule.level === 'deny')
  if (denied.length > 0) {
    throw new HarnessError(
      'rule_denied',
      `Not started. ${denied.map(({ rule, event }) => ruleNotice(rule, event)).join('\n')}`
    )
  }
  return hits.map(({ rule, event }) => noticeOf(rule, event))
}

/**
 * Result numbers in the manuscript that no claim backs, judged by the manuscript-number rule.
 * `unbacked` is the scanner's list ({ file, line, text, context }).
 */
export function manuscriptNumberNotices(unbacked, { rules = shippedAgentRules() } = {}) {
  if (unbacked.length === 0) {
    return []
  }
  const event = {
    when: 'write',
    path: unbacked[0].file,
    content: unbacked.map((item) => item.context).join('\n')
  }
  const shown = unbacked
    .slice(0, MAX_UNBACKED_SHOWN)
    .map((item) => `${item.file}:${item.line} ${item.text}`)
  const detail = `${unbacked.length} result-like number${unbacked.length === 1 ? ' has' : 's have'} no claim: ${shown.join('; ')}${
    unbacked.length > shown.length ? '; …' : ''
  }`
  return evaluateRules(rules, event, { minLevel: 'warn' }).map((rule) =>
    noticeOf(rule, event, detail)
  )
}

/** Runs before a command; may refuse it. */
export function backstopBefore(name, { options, passthrough }, env = process.env) {
  if (!backstopEnabled(env) || name !== 'run exec') {
    return []
  }
  return checkRunExecRules({
    experiment: options['--experiment'],
    argv: passthrough ?? [],
    cwd: options['--cwd'] ?? process.cwd()
  })
}

/** Runs after a command; returns notices about the paper's numbers. */
export async function backstopAfter(name, { project, options, result }, env = process.env) {
  if (!backstopEnabled(env)) {
    return []
  }
  if (name === 'verify' && options['--paper']) {
    return manuscriptNumberNotices(result.paper?.manuscript?.unbacked ?? [])
  }
  if (name === 'writing check') {
    const scan = await scanUnbackedNumbers(project, { file: options['--file'] ?? null }).catch(
      () => null
    )
    return manuscriptNumberNotices(scan?.unbacked ?? [])
  }
  return []
}

/** Rules that match one command or one write, for `rules check`. */
export function checkRules(event, { rules = shippedAgentRules() } = {}) {
  const matched = evaluateRules(rules, event)
  return {
    event,
    verdict: matched.some((rule) => rule.level === 'deny')
      ? 'deny'
      : matched.some((rule) => levelRank(rule.level) >= levelRank('warn'))
        ? 'warn'
        : 'allow',
    matches: matched.map((rule) => noticeOf(rule, event))
  }
}
