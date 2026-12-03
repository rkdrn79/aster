import { appendFile, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scanTranscriptDir, type TranscriptDirScan } from './research-token-ledger'
import { addTokenBucket, emptyTokenBucket } from './research-token-bucket'
import { assistantLine, sampleSessionLines } from './research-token-transcript.test-fixture'

let parent: string
let dir: string
let cacheRoot: string

beforeEach(async () => {
  parent = await mkdtemp(join(tmpdir(), 'aster-token-ledger-'))
  dir = join(parent, 'projects', '-p')
  cacheRoot = join(parent, 'cache')
  await mkdir(dir, { recursive: true })
})

afterEach(async () => {
  await rm(parent, { recursive: true, force: true })
})

function open() {
  return { deadline: Date.now() + 60_000, bytesLeft: Number.MAX_SAFE_INTEGER }
}

function sum(scan: TranscriptDirScan) {
  const total = emptyTokenBucket()
  for (const transcript of scan.transcripts) {
    for (const bucket of Object.values(transcript.state.hours)) {
      addTokenBucket(total, bucket)
    }
  }
  return total
}

const jsonl = (lines: string[]): string => `${lines.join('\n')}\n`

describe('scanTranscriptDir', () => {
  it('reads sessions and their subagent transcripts, then only what was appended', async () => {
    await writeFile(join(dir, 'session-a.jsonl'), jsonl(sampleSessionLines()))
    await mkdir(join(dir, 'session-a', 'subagents'), { recursive: true })
    await writeFile(
      join(dir, 'session-a', 'subagents', 'agent-1.jsonl'),
      jsonl([
        assistantLine({ id: 'sub-1', minutes: 3, sidechain: true, usage: { cacheRead: 7000 } })
      ])
    )
    const first = await scanTranscriptDir(dir, open(), cacheRoot)
    expect(first.transcripts.map((transcript) => transcript.key)).toEqual([
      'session-a.jsonl',
      'session-a/subagents/agent-1.jsonl'
    ])
    expect(first.transcripts[1].state.sessionId).toBe('session-a')
    expect(sum(first).calls).toBe(9)
    expect(sum(first).subagentCalls).toBe(1)
    expect(first.pendingBytes).toBe(0)
    expect(await readdir(cacheRoot)).toHaveLength(1)

    // A row still being written is left for the next read.
    await appendFile(
      join(dir, 'session-a.jsonl'),
      `${assistantLine({ id: 'm9', minutes: 20, usage: { cacheRead: 5000 } })}\n{"type":"assi`
    )
    const second = await scanTranscriptDir(dir, open(), cacheRoot)
    expect(sum(second).calls).toBe(10)
    expect(second.pendingBytes).toBe('{"type":"assi'.length)
  })

  it('counts history a resumed or forked session copied only once', async () => {
    const lines = sampleSessionLines()
    await writeFile(join(dir, 'session-a.jsonl'), jsonl(lines))
    await writeFile(
      join(dir, 'session-b.jsonl'),
      jsonl([
        ...lines.map((line) => line.replaceAll('session-a', 'session-b')),
        assistantLine({ id: 'b-own', minutes: 30, sessionId: 'session-b', usage: { cacheRead: 1 } })
      ])
    )
    const scan = await scanTranscriptDir(dir, open(), cacheRoot)
    expect(sum(scan).calls).toBe(9)
    expect(sum(scan).compactions).toBe(2)
    const [a, b] = scan.transcripts
    expect(Object.values(a.state.hours).reduce((n, bucket) => n + bucket.calls, 0)).toBe(8)
    expect(Object.values(b.state.hours).reduce((n, bucket) => n + bucket.calls, 0)).toBe(1)
  })

  it('reads a rewritten transcript again from its start', async () => {
    const path = join(dir, 'session-a.jsonl')
    await writeFile(path, jsonl(sampleSessionLines()))
    await scanTranscriptDir(dir, open(), cacheRoot)
    await writeFile(
      path,
      jsonl([assistantLine({ id: 'only', minutes: 0, usage: { cacheRead: 3 } })])
    )
    const scan = await scanTranscriptDir(dir, open(), cacheRoot)
    expect(sum(scan).calls).toBe(1)
    expect(sum(scan).cacheRead).toBe(3)
  })

  it('stops at its budget and resumes on the next read', async () => {
    const lines = Array.from({ length: 600 }, (_, index) =>
      assistantLine({ id: `m${index}`, minutes: index, usage: { cacheRead: 10 } })
    )
    await writeFile(join(dir, 'session-a.jsonl'), jsonl(lines))
    const spent = await scanTranscriptDir(
      dir,
      { deadline: Date.now() + 60_000, bytesLeft: 1 },
      cacheRoot
    )
    expect(sum(spent).calls).toBe(128)
    expect(spent.pendingBytes).toBeGreaterThan(0)
    const rest = await scanTranscriptDir(dir, open(), cacheRoot)
    expect(sum(rest).calls).toBe(600)
    expect(rest.pendingBytes).toBe(0)
  })
})
