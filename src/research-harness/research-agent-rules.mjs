import { AGENT_RULES } from './research-agent-rules-data.mjs'

/**
 * Agent rules: the matcher shared by the generator's verify step, the harness CLI backstop and
 * (as the reference semantics) the hook runtime. The rules themselves are generated from
 * resources/agent-rules.yaml into resources/agent-rules.json; read the YAML for what they say.
 *
 * Event shape (what a hook or a harness command observed):
 *   { when: 'run' | 'read' | 'write' | 'tool', command?, path?, tool?, content? }
 * Rule shape (resources/agent-rules.json):
 *   { id, when, match: { command?, path?, tool?, content? }, level, message, fix, check? }
 * A rule matches when its `when` equals the event's and every `match` field present matches:
 *   command  a regular expression, no flags, searched in the shell command text
 *   path     a glob (`**`, `*`, `?`, `{a,b}`); `\` in the event path counts as `/`
 *   tool     a regular expression that must match the whole tool name (a plain name is exact)
 *   content  a regular expression, no flags, searched in the text being written
 */

export const RULE_LEVELS = Object.freeze(['shadow', 'warn', 'deny'])
export const RULE_EVENTS = Object.freeze(['run', 'read', 'write', 'tool'])
/** Named checks a hook runtime must implement itself; a rule names one in `check`. */
export const RULE_CHECKS = Object.freeze(['unregistered-run', 'graph-node-scope'])

const RULE_ID = /^[a-z][a-z0-9-]{1,63}$/u
const MATCH_FIELDS = ['command', 'path', 'tool', 'content']
const MAX_NOTICE_COMMAND = 300

/** Where a rule of this level stands: shadow < warn < deny. */
export function levelRank(level) {
  return RULE_LEVELS.indexOf(level)
}

function globSource(glob) {
  let source = ''
  let depth = 0
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index]
    if (char === '*') {
      if (glob[index + 1] === '*') {
        index += 1
        if (glob[index + 1] === '/') {
          index += 1
          source += '(?:.*/)?'
        } else {
          source += '.*'
        }
      } else {
        source += '[^/]*'
      }
    } else if (char === '?') {
      source += '[^/]'
    } else if (char === '{') {
      depth += 1
      source += '(?:'
    } else if (char === '}' && depth > 0) {
      depth -= 1
      source += ')'
    } else if (char === ',' && depth > 0) {
      source += '|'
    } else {
      source += char.replace(/[.+^$()|[\]\\/]/gu, '\\$&')
    }
  }
  if (depth !== 0) {
    throw new Error(`Unbalanced { in glob: ${glob}`)
  }
  return source
}

export function globToRegExp(glob) {
  return new RegExp(`^${globSource(glob)}$`, 'u')
}

function toPosix(value) {
  return value.replaceAll('\\', '/')
}

const compiled = new WeakMap()

/** Compiled matchers of one rule; throws when a pattern is not a valid regular expression. */
function compileRule(rule) {
  const cached = compiled.get(rule)
  if (cached) {
    return cached
  }
  const match = rule.match ?? {}
  const result = {
    command: match.command === undefined ? null : new RegExp(match.command),
    path: match.path === undefined ? null : globToRegExp(match.path),
    tool: match.tool === undefined ? null : new RegExp(`^(?:${match.tool})$`),
    content: match.content === undefined ? null : new RegExp(match.content)
  }
  compiled.set(rule, result)
  return result
}

export function ruleMatches(rule, event) {
  if (rule.when !== event.when) {
    return false
  }
  const matchers = compileRule(rule)
  const present = Object.entries(matchers).filter(([, matcher]) => matcher !== null)
  if (present.length === 0) {
    return false
  }
  return present.every(([field, matcher]) => {
    const value = event[field]
    if (typeof value !== 'string') {
      return false
    }
    return matcher.test(field === 'path' ? toPosix(value) : value)
  })
}

/** Rules that match the event, strongest level first; `minLevel` drops weaker ones. */
export function evaluateRules(rules, event, { minLevel = 'shadow' } = {}) {
  return rules
    .filter((rule) => levelRank(rule.level) >= levelRank(minLevel) && ruleMatches(rule, event))
    .sort((left, right) => levelRank(right.level) - levelRank(left.level))
}

/** The rules shipped with this build of the harness. */
export function shippedAgentRules() {
  return AGENT_RULES
}

function oneLine(text, limit) {
  const flat = text.replace(/\s+/gu, ' ').trim()
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat
}

/** Start and end offsets of the simple commands of a shell command line. */
function simpleCommandRanges(command) {
  const ranges = []
  let start = 0
  let quote = null
  for (let index = 0; index < command.length; index += 1) {
    const char = command[index]
    if (quote) {
      if (char === '\\' && quote === '"') {
        index += 1
      } else if (char === quote) {
        quote = null
      }
      continue
    }
    const redirect =
      char === '&' &&
      [command[index - 1], command[index + 1]].some((next) => next === '>' || next === '<')
    if (char === "'" || char === '"') {
      quote = char
    } else if (char === '\\') {
      index += 1
    } else if (char === ';' || char === '\n' || char === '|' || (char === '&' && !redirect)) {
      ranges.push([start, index])
      start = index + 1
    }
  }
  ranges.push([start, command.length])
  return ranges
}

/**
 * The simple command of `command` that contains offset `position`: the text between the
 * separators `;` `&&` `||` `|` `&` and a newline that are not inside quotes. `&` in a redirect
 * (`2>&1`, `&>`) is not a separator. A leading `VAR=value` word gets `env ` in front, so the
 * segment can follow `run exec --`, which starts a program, not a shell assignment.
 */
export function commandSegment(command, position) {
  const [from, to] = simpleCommandRanges(command).find(
    ([start, end]) => position >= start && position <= end
  ) ?? [0, command.length]
  const segment = command
    .slice(from, to)
    .replace(/\s+#.*$/u, '')
    .trim()
  return /^[A-Za-z_][A-Za-z0-9_]*=/u.test(segment) ? `env ${segment}` : segment
}

/** The launch (or write) a rule matched in the command: its own simple command. */
function matchedSegment(rule, event) {
  const matcher = compiled.get(rule)?.command
  if (!matcher || typeof event.command !== 'string') {
    return oneLine(event.command ?? '', MAX_NOTICE_COMMAND)
  }
  const found = matcher.exec(event.command)
  const position = found ? Math.max(0, found.index + found[0].length - 1) : 0
  return oneLine(commandSegment(event.command, position), MAX_NOTICE_COMMAND)
}

/** `Rule <id> (<level>): <message>` then the fix, with {command} and {path} filled in. */
export function ruleNotice(rule, event = {}) {
  const fix = rule.fix
    .replaceAll('{command}', matchedSegment(rule, event))
    .replaceAll('{path}', event.path ?? '')
  return `Rule ${rule.id} (${rule.level}): ${rule.message}\nFix: ${fix.trim()}`
}

/** Problems with a rules list; an empty array means the list is valid. */
export function validateAgentRules(rules) {
  if (!Array.isArray(rules) || rules.length === 0) {
    return ['Rules must be a nonempty array']
  }
  const issues = []
  const seen = new Set()
  for (const [index, rule] of rules.entries()) {
    const name = typeof rule?.id === 'string' ? rule.id : `#${index}`
    const problem = (text) => issues.push(`${name}: ${text}`)
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
      issues.push(`${name}: not an object`)
      continue
    }
    if (typeof rule.id !== 'string' || !RULE_ID.test(rule.id)) {
      problem('id must be lowercase letters, digits and hyphens')
    } else if (seen.has(rule.id)) {
      problem('duplicate id')
    }
    seen.add(rule.id)
    if (!RULE_EVENTS.includes(rule.when)) {
      problem(`when must be one of ${RULE_EVENTS.join(', ')}`)
    }
    if (!RULE_LEVELS.includes(rule.level)) {
      problem(`level must be one of ${RULE_LEVELS.join(', ')}`)
    }
    for (const field of ['message', 'fix']) {
      if (typeof rule[field] !== 'string' || !rule[field].trim()) {
        problem(`${field} must be a nonempty string`)
      }
    }
    if (rule.check !== undefined && !RULE_CHECKS.includes(rule.check)) {
      problem(`check must be one of ${RULE_CHECKS.join(', ')}`)
    }
    const match = rule.match
    if (!match || typeof match !== 'object' || Array.isArray(match)) {
      problem('match must be an object')
      continue
    }
    for (const key of Object.keys(match)) {
      if (!MATCH_FIELDS.includes(key)) {
        problem(`unknown match field ${key}`)
      }
    }
    for (const field of MATCH_FIELDS) {
      if (match[field] !== undefined && (typeof match[field] !== 'string' || !match[field])) {
        problem(`match.${field} must be a nonempty string`)
      }
    }
    const required = { run: 'command', read: 'path', write: 'path', tool: 'tool' }[rule.when]
    if (required && !match[required]) {
      problem(`a ${rule.when} rule needs match.${required}`)
    }
    try {
      compileRule(rule)
    } catch (error) {
      problem(`a match pattern does not compile: ${error.message}`)
    }
  }
  return issues
}

/**
 * Launches that no Run registered. `launches` are the commands a session started outside
 * `run exec` (`{ at, command }`); `runs` are the Runs this session registered (`{ createdAt }`).
 * Each Run accounts for one launch, oldest launch first, so what is left is unregistered.
 * This is the reference for the `unregistered-run` check on the Stop rule.
 */
export function unregisteredLaunches(launches, runs) {
  const ordered = [...launches].sort((left, right) => Date.parse(left.at) - Date.parse(right.at))
  return ordered.slice(Math.min(runs.length, ordered.length))
}
