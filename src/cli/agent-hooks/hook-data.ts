import { isAbsolute, relative, resolve } from 'node:path'
import { isRecord, readString, type AgentRule, type RoutingEntry } from './hook-types'

const RULE_WHEN = ['run', 'read', 'write', 'tool'] as const
const RULE_LEVELS = ['shadow', 'warn', 'deny'] as const

function stringList(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : undefined
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | undefined {
  return values.find((entry) => entry === value)
}

/** `resources/skills/routing.json` (G, SK-D); entries that do not fit the contract are skipped. */
export function parseRouting(value: unknown): RoutingEntry[] {
  if (!Array.isArray(value)) {
    return []
  }
  const entries: RoutingEntry[] = []
  for (const raw of value) {
    if (!isRecord(raw) || !readString(raw.skill) || !readString(raw.hint)) {
      continue
    }
    const triggers = isRecord(raw.triggers) ? raw.triggers : {}
    entries.push({
      skill: String(raw.skill),
      ...(readString(raw.reference) ? { reference: String(raw.reference) } : {}),
      hint: String(raw.hint),
      ...(readString(raw.summary) ? { summary: String(raw.summary) } : {}),
      ...(readString(raw.when) ? { when: String(raw.when) } : {}),
      triggers: {
        commands: stringList(triggers.commands),
        paths: stringList(triggers.paths),
        kinds: stringList(triggers.kinds),
        prompt: stringList(triggers.prompt),
        ko: stringList(triggers.ko)
      }
    })
  }
  return entries
}

/** `resources/agent-rules.json` (P1-H); entries that do not fit the contract are skipped. */
export function parseAgentRules(value: unknown): AgentRule[] {
  if (!Array.isArray(value)) {
    return []
  }
  const rules: AgentRule[] = []
  for (const raw of value) {
    if (!isRecord(raw)) {
      continue
    }
    const when = oneOf(RULE_WHEN, raw.when)
    const level = oneOf(RULE_LEVELS, raw.level)
    const id = readString(raw.id)
    const match = isRecord(raw.match) ? raw.match : null
    if (!when || !level || !id || !match) {
      continue
    }
    rules.push({
      id,
      when,
      level,
      match: {
        command: readString(match.command),
        path: readString(match.path),
        tool: readString(match.tool),
        content: readString(match.content)
      },
      message: readString(raw.message) ?? '',
      fix: readString(raw.fix) ?? '',
      ...(readString(raw.check) ? { check: String(raw.check) } : {})
    })
  }
  return rules
}

const regexCache = new Map<string, RegExp | null>()

/** A data-file regex; `(?i)` up front makes it case-insensitive. Invalid patterns never match. */
export function compilePattern(pattern: string): RegExp | null {
  const cached = regexCache.get(pattern)
  if (cached !== undefined) {
    return cached
  }
  let compiled: RegExp | null
  try {
    compiled = pattern.startsWith('(?i)') ? new RegExp(pattern.slice(4), 'i') : new RegExp(pattern)
  } catch {
    compiled = null
  }
  regexCache.set(pattern, compiled)
  return compiled
}

function escapeRegex(text: string): string {
  return text.replace(/[.+^$()|[\]\\]/g, '\\$&')
}

/** `**`, `*`, `?` and `{a,b}`; a pattern without `/` matches the file name at any depth. */
export function globToRegExp(glob: string): RegExp {
  let source = ''
  let inBraces = false
  for (let index = 0; index < glob.length; index++) {
    const char = glob[index]
    if (char === '*') {
      if (glob[index + 1] === '*') {
        index++
        if (glob[index + 1] === '/') {
          index++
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
      inBraces = true
      source += '(?:'
    } else if (char === '}' && inBraces) {
      inBraces = false
      source += ')'
    } else if (char === ',' && inBraces) {
      source += '|'
    } else {
      source += escapeRegex(char)
    }
  }
  return new RegExp(glob.includes('/') ? `^${source}$` : `(?:^|/)${source}$`)
}

const globCache = new Map<string, RegExp>()

export function matchesGlob(glob: string, filePath: string, cwd: string | undefined): boolean {
  let pattern = globCache.get(glob)
  if (!pattern) {
    pattern = globToRegExp(glob)
    globCache.set(glob, pattern)
  }
  const absolute = cwd && !isAbsolute(filePath) ? resolve(cwd, filePath) : filePath
  if (pattern.test(absolute.replaceAll('\\', '/'))) {
    return true
  }
  if (!cwd) {
    return false
  }
  const fromCwd = relative(cwd, absolute).replaceAll('\\', '/')
  return !fromCwd.startsWith('../') && pattern.test(fromCwd)
}
