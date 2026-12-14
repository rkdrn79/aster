import { lstat, open, readdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

// The person's last request, read from the agent's own Claude or Codex transcript.

const TRANSCRIPT_TAIL_BYTES = 4 * 1024 * 1024
const CODEX_FILES_SCANNED = 400

async function exists(target) {
  return lstat(target).then(
    () => true,
    () => false
  )
}

async function readTail(file, bytes) {
  const handle = await open(file, 'r')
  try {
    const { size } = await handle.stat()
    const length = Math.min(size, bytes)
    const buffer = Buffer.alloc(length)
    await handle.read(buffer, 0, length, size - length)
    const lines = buffer.toString('utf8').split(/\r?\n/u)
    return length < size ? lines.slice(1) : lines
  } finally {
    await handle.close()
  }
}

function claudeUserText(record) {
  if (record?.type !== 'user' || record.isMeta || record.isCompactSummary) {
    return null
  }
  const content = record.message?.content
  const text =
    typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content
            .filter((block) => block?.type === 'text' && typeof block.text === 'string')
            .map((block) => block.text)
            .join('\n')
        : ''
  const trimmed = text.trim()
  if (!trimmed || /^<(command-|local-command-|system-reminder|bash-)/u.test(trimmed)) {
    return null
  }
  return trimmed
}

function codexUserText(record) {
  const payload = record?.payload
  if (record?.type === 'event_msg' && payload?.type === 'user_message') {
    return typeof payload.message === 'string' && payload.message.trim()
      ? payload.message.trim()
      : null
  }
  if (record?.type === 'response_item' && payload?.type === 'message' && payload.role === 'user') {
    const text = (payload.content ?? [])
      .filter((block) => block?.type === 'input_text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n')
      .trim()
    return text && !/^<(environment_context|user_instructions|permissions)/u.test(text)
      ? text
      : null
  }
  return null
}

async function claudeTranscript(sessionId, env) {
  const home = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
  const projects = path.join(home, 'projects')
  const folders = await readdir(projects, { withFileTypes: true }).catch(() => [])
  for (const folder of folders) {
    if (folder.isDirectory()) {
      const candidate = path.join(projects, folder.name, `${sessionId}.jsonl`)
      if (await exists(candidate)) {
        return candidate
      }
    }
  }
  return null
}

async function codexTranscript(sessionId, env) {
  const root = path.join(env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions')
  let scanned = 0
  const walk = async (directory, depth) => {
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
    entries.sort((left, right) => right.name.localeCompare(left.name))
    for (const entry of entries) {
      if (scanned >= CODEX_FILES_SCANNED) {
        return null
      }
      const target = path.join(directory, entry.name)
      if (entry.isDirectory() && depth < 3) {
        const found = await walk(target, depth + 1)
        if (found) {
          return found
        }
      } else if (entry.isFile()) {
        scanned += 1
        if (entry.name.endsWith(`${sessionId}.jsonl`)) {
          return target
        }
      }
    }
    return null
  }
  return walk(root, 0)
}

/**
 * The person's last request in a Claude or Codex transcript, verbatim; null when the transcript
 * cannot be found or read. `session` is a session ID or a transcript path.
 */
export async function lastUserRequestFromTranscript(session, { env = process.env } = {}) {
  if (typeof session !== 'string' || !session.trim()) {
    return null
  }
  const value = session.trim()
  let file = null
  if (value.endsWith('.jsonl') && (await exists(value))) {
    file = value
  } else if (/^[A-Za-z0-9._-]{4,128}$/u.test(value)) {
    file = (await claudeTranscript(value, env)) ?? (await codexTranscript(value, env))
  }
  if (!file) {
    return null
  }
  const lines = await readTail(file, TRANSCRIPT_TAIL_BYTES).catch(() => [])
  for (let index = lines.length - 1; index >= 0; index--) {
    if (!lines[index].trim()) {
      continue
    }
    let record
    try {
      record = JSON.parse(lines[index])
    } catch {
      continue
    }
    const text = claudeUserText(record) ?? codexUserText(record)
    if (text) {
      return { text, source: file }
    }
  }
  return null
}
