import { isRecord, readString, type HookInput } from '../hook-types'
import { bashCommand, toolInput, toolName } from '../tool-targets'

/** Fields that change between otherwise identical calls. */
const VOLATILE_INPUT_KEYS = new Set(['description', 'timeout', 'run_in_background'])

export function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`
  }
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value)
      .filter(([key]) => !VOLATILE_INPUT_KEYS.has(key))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`)
      .join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** FNV-1a; node:crypto alone costs more start-up time than this whole hook spends hashing. */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/** A short, non-reversible identity of a text: its hash and length. */
export function fingerprint(text: string): string {
  return `${fnv1a(text)}-${text.length.toString(36)}`
}

/** The call as the agent made it: tool and input with volatile fields and extra spaces ignored. */
export function callSignature(input: HookInput): string {
  const command = bashCommand(input)
  const key =
    command !== undefined ? command.trim().replace(/\s+/g, ' ') : stableJson(toolInput(input))
  return fingerprint(`${toolName(input)}\n${key}`)
}

export function describeCall(input: HookInput): string {
  const command = bashCommand(input)
  const text = command ?? stableJson(toolInput(input))
  return `${toolName(input)}${command !== undefined ? '' : ' with'} \`${text.length > 160 ? `${text.slice(0, 160)}…` : text}\``
}

/** What a tool call printed, as one text: Bash output, a file's text, or the response as JSON. */
export function resultText(input: HookInput): string {
  const response = input.tool_response
  if (typeof response === 'string') {
    return response
  }
  if (!isRecord(response)) {
    return response === undefined ? '' : stableJson(response)
  }
  const file = isRecord(response.file) ? readString(response.file.content) : undefined
  const parts = [readString(response.stdout), readString(response.stderr), file].filter(
    (part): part is string => part !== undefined
  )
  return parts.length > 0 ? parts.join('\n') : stableJson(response)
}
