import {
  appendFileSync,
  closeSync,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { AGENT_HOOK_NOTICE_PATHNAME } from '../../shared/agent-hook-notice'
import { parseAgentRules, parseRouting } from './hook-data'
import type {
  AgentHookNotice,
  AgentHookServices,
  AgentRule,
  AsterCommandResult,
  RoutingEntry
} from './hook-types'

const MAX_CLI_OUTPUT_BYTES = 256 * 1024
const NOTICE_TIMEOUT_MS = 800

declare const __ASTER_AGENT_HOOK_ROUTING__: unknown
declare const __ASTER_AGENT_HOOK_RULES__: unknown
/** `{ "<skill>#<reference>": "<text without frontmatter>" }` as one JSON string, parsed on use. */
declare const __ASTER_AGENT_HOOK_REFERENCES__: string

type Env = Readonly<Record<string, string | undefined>>

/** The CLI a hook may call back into: Aster's own launcher first, so a global install cannot win. */
export function resolveAsterCommand(env: Env): string {
  if (env.ASTER_AGENT_HOOK_CLI) {
    return env.ASTER_AGENT_HOOK_CLI
  }
  if (env.ORCA_CLI_COMMAND && isAbsolute(env.ORCA_CLI_COMMAND)) {
    return env.ORCA_CLI_COMMAND
  }
  if (env.ORCA_CLI_BIN_DIR && existsSync(join(env.ORCA_CLI_BIN_DIR, 'aster'))) {
    return join(env.ORCA_CLI_BIN_DIR, 'aster')
  }
  return 'aster'
}

// Why lazy imports: child_process and http load on every hook otherwise, and most hooks need neither.
function runAster(env: Env) {
  return async (args: string[], options: { cwd?: string; timeoutMs: number }) => {
    const { execFile } = await import('node:child_process')
    return new Promise<AsterCommandResult>((resolve) => {
      try {
        execFile(
          resolveAsterCommand(env),
          args,
          {
            cwd: options.cwd && existsSync(options.cwd) ? options.cwd : undefined,
            timeout: options.timeoutMs,
            maxBuffer: MAX_CLI_OUTPUT_BYTES,
            encoding: 'utf8',
            windowsHide: true
          },
          (error, stdout) => {
            const code = error ? (typeof error.code === 'number' ? error.code : null) : 0
            resolve({ code, stdout: typeof stdout === 'string' ? stdout : '' })
          }
        )
      } catch {
        resolve({ code: null, stdout: '' })
      }
    })
  }
}

/** The endpoint file a long-lived pane refreshes when Aster restarts on a new port. */
function hookEndpoint(env: Env): { port?: string; token?: string } {
  const values: Record<string, string> = {}
  if (env.ORCA_AGENT_HOOK_ENDPOINT) {
    try {
      for (const line of readFileSync(env.ORCA_AGENT_HOOK_ENDPOINT, 'utf8').split(/\r?\n/)) {
        const match = /^(?:set\s+)?([A-Z0-9_]+)=(.*)$/.exec(line)
        if (match) {
          values[match[1]] = match[2].replace(/^['"]|['"]$/g, '')
        }
      }
    } catch {
      // A missing endpoint file falls back to the launch env.
    }
  }
  return {
    port: values.ORCA_AGENT_HOOK_PORT || env.ORCA_AGENT_HOOK_PORT,
    token: values.ORCA_AGENT_HOOK_TOKEN || env.ORCA_AGENT_HOOK_TOKEN
  }
}

function notify(env: Env) {
  return async (notice: AgentHookNotice) => {
    const { port, token } = hookEndpoint(env)
    if (!port || !token || !/^\d+$/.test(port)) {
      return
    }
    const { request } = await import('node:http')
    return new Promise<void>((resolve) => {
      const body = JSON.stringify({
        ...notice,
        paneKey: env.ORCA_PANE_KEY ?? '',
        agentSessionId: env.ORCA_AGENT_SESSION_ID ?? '',
        worktreeId: env.ORCA_WORKTREE_ID ?? ''
      })
      try {
        const req = request(
          {
            host: '127.0.0.1',
            port: Number(port),
            method: 'POST',
            path: AGENT_HOOK_NOTICE_PATHNAME,
            timeout: NOTICE_TIMEOUT_MS,
            headers: {
              'content-type': 'application/json',
              'content-length': Buffer.byteLength(body),
              'x-orca-agent-hook-token': token
            }
          },
          (res) => {
            res.resume()
            res.on('end', () => resolve())
          }
        )
        req.on('timeout', () => req.destroy())
        req.on('error', () => resolve())
        req.end(body)
      } catch {
        resolve()
      }
    })
  }
}

function readTail(path: string, bytes: number): string | null {
  let fd: number | null = null
  try {
    fd = openSync(path, 'r')
    const size = fstatSync(fd).size
    const length = Math.min(size, bytes)
    const buffer = Buffer.alloc(length)
    readSync(fd, buffer, 0, length, size - length)
    return buffer.toString('utf8')
  } catch {
    return null
  } finally {
    if (fd !== null) {
      closeSync(fd)
    }
  }
}

/** The bundle generator defines these; unbundled (tests, the tsc CLI build) they do not exist. */
function embedded(read: () => unknown): unknown {
  try {
    return read()
  } catch {
    return []
  }
}

function embeddedReferences(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(__ASTER_AGENT_HOOK_REFERENCES__)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? Object.fromEntries(
          Object.entries(parsed).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string'
          )
        )
      : {}
  } catch {
    return {}
  }
}

/** A directory of `<skill>/references/<name>.md` files, for testing a reference change. */
function referenceFromDirectory(root: string, skill: string, reference: string): string | null {
  if (!/^[a-z0-9-]+$/.test(skill) || !/^[a-z0-9-]+$/.test(reference)) {
    return null
  }
  try {
    const text = readFileSync(join(root, skill, 'references', `${reference}.md`), 'utf8')
    return text.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '').replace(/^\n+/, '')
  } catch {
    return null
  }
}

function loadJson(file: string | undefined, fallback: unknown): unknown {
  if (file) {
    try {
      return JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      return []
    }
  }
  return fallback
}

export function createDefaultServices(env: Env): AgentHookServices {
  let routing: readonly RoutingEntry[] | null = null
  let rules: readonly AgentRule[] | null = null
  let references: Record<string, string> | null = null
  return {
    runAster: runAster(env),
    notify: notify(env),
    statFile(path) {
      try {
        const stat = statSync(path)
        return stat.isFile() ? { mtimeMs: Math.floor(stat.mtimeMs), size: stat.size } : null
      } catch {
        return null
      }
    },
    writeFile(path, content) {
      try {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
        writeFileSync(path, content, { mode: 0o600 })
        return true
      } catch {
        return false
      }
    },
    appendLine(path, line) {
      try {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
        appendFileSync(path, `${line}\n`, { mode: 0o600 })
      } catch {
        // Shadow and debug logs are best effort.
      }
    },
    readTail,
    hasEntries(path) {
      try {
        return readdirSync(path).length > 0
      } catch {
        return false
      }
    },
    readText(path, maxBytes) {
      try {
        return statSync(path).size <= maxBytes ? readFileSync(path, 'utf8') : null
      } catch {
        return null
      }
    },
    routing() {
      routing ??= parseRouting(
        loadJson(
          env.ASTER_AGENT_HOOK_ROUTING_FILE,
          embedded(() => __ASTER_AGENT_HOOK_ROUTING__)
        )
      )
      return routing
    },
    referenceBody(skill, reference) {
      if (env.ASTER_AGENT_HOOK_REFERENCES_DIR) {
        return referenceFromDirectory(env.ASTER_AGENT_HOOK_REFERENCES_DIR, skill, reference)
      }
      references ??= embeddedReferences()
      return references[`${skill}#${reference}`] ?? null
    },
    rules() {
      rules ??= parseAgentRules(
        loadJson(
          env.ASTER_AGENT_HOOK_RULES_FILE,
          embedded(() => __ASTER_AGENT_HOOK_RULES__)
        )
      )
      return rules
    }
  }
}
