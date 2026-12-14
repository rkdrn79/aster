import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, realpath, rm, stat, utimes, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  buildRunDigest,
  digestLines,
  lastMetricRows,
  readRunDigest
} from './research-log-digest.mjs'
import {
  MAX_OUTPUT_CHARS,
  grepLog,
  logMatcher,
  searchLogText,
  searchRunLogs,
  showLogText,
  showRunLog
} from './research-log-excerpts.mjs'
import { cleanLogLine, logExtent, scanLines, tailLines } from './research-log-scan.mjs'
import { createExperiment, createRun } from './research-project.mjs'
import { resolveRunReference, updateRunManifest } from './research-run-manifest.mjs'

const cli = path.join(import.meta.dirname, 'cli.mjs')

function runCli(args, { cwd, env = {} }) {
  const child = spawn(process.execPath, [cli, ...args], {
    cwd,
    env: { ...process.env, ASTER_RULES_BACKSTOP: '0', ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => (stdout += chunk))
  child.stderr.on('data', (chunk) => (stderr += chunk))
  return new Promise((resolve) => child.on('close', (code) => resolve({ code, stdout, stderr })))
}

async function withProject(task) {
  const project = await realpath(await mkdtemp(path.join(os.tmpdir(), 'aster-log-')))
  try {
    await createExperiment(project, 'lora')
    await task(project)
  } finally {
    await rm(project, { recursive: true, force: true })
  }
}

async function addRun(project, id, { log = '', metrics = [], experiment = 'lora' } = {}) {
  await createExperiment(project, experiment)
  const created = await createRun(project, { experiment, name: id, id })
  await writeFile(created.paths.log, log)
  if (metrics.length) {
    await writeFile(
      created.paths.metrics,
      metrics.map((row) => `${JSON.stringify({ schemaVersion: 1, runId: id, ...row })}\n`).join('')
    )
  }
  return resolveRunReference(project, `${experiment}/${id}`)
}

const numbered = (count, text = (n) => `line ${n}`) =>
  Array.from({ length: count }, (_, index) => text(index + 1)).join('\n')

test('log lines read clean: no colors, and a progress bar shows its last redraw', () => {
  assert.equal(cleanLogLine('\u001b[31mERROR\u001b[0m done'), 'ERROR done')
  assert.equal(cleanLogLine('10%|█ |\r50%|████ |\r100%|█████|'), '100%|█████|')
  assert.equal(cleanLogLine('plain'), 'plain')
})

test('scanning from a byte offset drops the partial line and keeps true line numbers', async () => {
  await withProject(async (project) => {
    const file = path.join(project, 'plain.log')
    await writeFile(file, `${numbered(50)}\n`)
    const seen = []
    await scanLines(file, { from: 100, onLine: (text, n) => seen.push([n, text]) })
    // The partial line at byte 100 is dropped; every line after it keeps its true number.
    assert.ok(seen.length > 0 && seen.length < 50)
    for (const [n, text] of seen) {
      assert.equal(text, `line ${n}`)
    }
    assert.equal(seen.at(-1)[0], 50)
    // A scan from a line start loses nothing.
    const lineStart = Buffer.byteLength(`${numbered(20)}\n`)
    const exact = []
    await scanLines(file, { from: lineStart, onLine: (text, n) => exact.push([n, text]) })
    assert.deepEqual(exact[0], [21, 'line 21'])
    const stopped = []
    await scanLines(file, {
      onLine: (text, n) => {
        stopped.push(n)
        return n < 3
      }
    })
    assert.deepEqual(stopped, [1, 2, 3])
  })
})

test('the tail has true line numbers, and a file without a final newline counts its last line', async () => {
  await withProject(async (project) => {
    const file = path.join(project, 'tail.log')
    await writeFile(file, numbered(120))
    assert.deepEqual(await logExtent(file), { bytes: Buffer.byteLength(numbered(120)), lines: 120 })
    const tail = await tailLines(file, 3)
    assert.deepEqual(tail.lines, [
      { n: 118, text: 'line 118' },
      { n: 119, text: 'line 119' },
      { n: 120, text: 'line 120' }
    ])
    assert.equal(tail.totalLines, 120)
    assert.deepEqual(await tailLines(path.join(project, 'none.log'), 3), {
      totalLines: 0,
      lines: []
    })
    const all = await tailLines(file, 500)
    assert.equal(all.lines.length, 120)
    assert.equal(all.lines[0].n, 1)
  })
})

test('grep returns blocks with context, merges close matches, and keeps the newest or the first', async () => {
  await withProject(async (project) => {
    const file = path.join(project, 'grep.log')
    await writeFile(
      file,
      `${numbered(100, (n) => (n % 25 === 0 || n === 26 ? `ERROR at ${n}` : `ok ${n}`))}\n`
    )
    const matcher = logMatcher('error at', { regex: false })
    const last = await grepLog(file, matcher, {
      context: 1,
      keep: 'last',
      maxBlocks: 2,
      scanBytes: 1 << 20
    })
    assert.equal(last.matches, 5)
    assert.equal(last.droppedBlocks, 2)
    assert.deepEqual(
      last.blocks.map((block) => [block.from, block.to]),
      [
        [74, 76],
        [99, 100]
      ]
    )
    assert.deepEqual(
      last.blocks[0].lines.map((line) => line.match),
      [false, true, false]
    )
    const first = await grepLog(file, matcher, {
      context: 1,
      keep: 'first',
      maxBlocks: 2,
      scanBytes: 1 << 20
    })
    assert.deepEqual(
      first.blocks.map((block) => [block.from, block.to]),
      [
        [24, 27],
        [49, 51]
      ]
    )
    assert.equal(first.stoppedEarly, true)
    // 25 and 26 are adjacent matches: one block, both marked.
    assert.deepEqual(
      first.blocks[0].lines.map((line) => line.match),
      [false, true, true, false]
    )
    const partial = await grepLog(file, matcher, {
      context: 0,
      keep: 'last',
      maxBlocks: 9,
      scanBytes: 60
    })
    assert.equal(partial.partial, true)
    assert.ok(partial.blocks.every((block) => block.from > 90))
    assert.equal(partial.blocks.at(-1).to, 100)
  })
})

test('log matching is literal and case-insensitive unless it is a regex', () => {
  assert.ok(logMatcher('a.b').test('A.B'))
  assert.ok(!logMatcher('a.b').test('axb'))
  assert.ok(logMatcher('a.b', { regex: true }).test('axb'))
  assert.throws(() => logMatcher('(', { regex: true }), /Not a valid regular expression/u)
  assert.throws(() => logMatcher(''), /non-empty/u)
})

test('the digest reports last metrics, error hits, the stderr tail on failure, and the SLURM state', async () => {
  await withProject(async (project) => {
    const log = [
      ...Array.from({ length: 40 }, (_, index) => `step ${index} loss ${1 / (index + 1)}`),
      'RuntimeError: CUDA out of memory. Tried to allocate 2.00 GiB',
      'loss: nan',
      'Traceback (most recent call last):',
      '  File "train.py", line 3, in <module>',
      'slurmstepd: error: *** JOB 4242 ON gpu01 CANCELLED AT 2026-12-14T10:00:00 DUE TO TIME LIMIT ***',
      'Killed'
    ].join('\n')
    const run = await addRun(project, 'seed-1', {
      log: `${log}\n`,
      metrics: [
        { step: 10, split: 'train', metrics: { loss: 0.31, lr: 0.001 } },
        { step: 10, split: 'val', metrics: { loss: 0.4, acc: 0.8 } },
        { step: 20, split: 'val', metrics: { loss: 0.35, acc: 0.85, note: 'text' } }
      ]
    })
    await updateRunManifest(run.paths, (manifest) => ({
      ...manifest,
      execution: { ...manifest.execution, state: 'failed', exitCode: 137 },
      launch: { startedAt: '2026-12-14T09:00:00Z', durationMs: 3_600_000, signal: null },
      job: {
        scheduler: 'slurm',
        jobId: '4242',
        state: 'TIMEOUT',
        reason: 'TimeLimit',
        host: 'gpu01',
        observedAt: '2026-12-14T10:00:01Z',
        ignored: 'x'
      }
    }))
    const stderrLines = Array.from({ length: 30 }, (_, index) => `stderr ${index + 1}`)
    const digest = await buildRunDigest(run, { stderrLines })
    assert.equal(digest.state, 'failed')
    assert.equal(digest.exitCode, 137)
    assert.deepEqual(digest.log, {
      file: 'train.log',
      bytes: Buffer.byteLength(`${log}\n`),
      lines: 46,
      scanned: 'all'
    })
    assert.deepEqual(
      digest.lastMetrics.map((row) => [row.split, row.step, row.metrics]),
      [
        ['val', 20, { loss: 0.35, acc: 0.85 }],
        ['train', 10, { loss: 0.31, lr: 0.001 }]
      ]
    )
    assert.deepEqual(
      digest.errors.map((hit) => [hit.id, hit.count, hit.first.line, hit.last.line]),
      [
        ['oom', 1, 41, 41],
        ['nan', 1, 42, 42],
        ['traceback', 1, 43, 43],
        ['killed', 2, 45, 46]
      ]
    )
    assert.equal(digest.tail.source, 'stderr')
    assert.equal(digest.tail.lines.length, 20)
    assert.equal(digest.tail.lines.at(-1), 'stderr 30')
    assert.deepEqual(digest.slurm, {
      jobId: '4242',
      state: 'TIMEOUT',
      reason: 'TimeLimit',
      host: 'gpu01',
      observedAt: '2026-12-14T10:00:01Z'
    })
    assert.ok(Buffer.byteLength(JSON.stringify(digest, null, 2)) < 6000)
    const text = digestLines(digest).join('\n')
    assert.match(text, /failed · exit 137 · after 1h 0m/u)
    assert.match(text, /Last metrics \(val\) step 20: loss 0\.35 acc 0\.85/u)
    assert.match(text, /SLURM job 4242: TIMEOUT \(TimeLimit\)/u)
    assert.match(text, /Last 20 stderr lines:/u)
  })
})

test('a digest without stderr falls back to the log tail, and a succeeded Run carries no tail', async () => {
  await withProject(async (project) => {
    const failed = await addRun(project, 'bad', { log: `${numbered(60)}\n` })
    await updateRunManifest(failed.paths, (manifest) => ({
      ...manifest,
      execution: { ...manifest.execution, state: 'failed', exitCode: 1 }
    }))
    const fromLog = await buildRunDigest(failed)
    assert.equal(fromLog.tail.source, 'log')
    assert.equal(fromLog.tail.lines.length, 20)
    assert.equal(fromLog.tail.lines.at(-1), 'line 60')
    assert.deepEqual(fromLog.errors, [])
    const fine = await addRun(project, 'good', { log: 'all well\n' })
    await updateRunManifest(fine.paths, (manifest) => ({
      ...manifest,
      execution: { ...manifest.execution, state: 'succeeded', exitCode: 0 }
    }))
    const digest = await buildRunDigest(fine, { stderrLines: ['noise'] })
    assert.equal(digest.tail, null)
    assert.equal(digest.slurm, null)
    const none = await addRun(project, 'empty')
    assert.equal((await buildRunDigest(none)).log.lines, 0)
  })
})

test('a log over 24 MiB is read at both ends, with line numbers that still point at the file', async () => {
  await withProject(async (project) => {
    const filler = 'x'.repeat(78)
    const body = Array.from({ length: 330_000 }, () => filler).join('\n')
    const lines = body.split('\n')
    lines[10] = 'CUDA out of memory (early)'
    lines[lines.length - 5] = 'CUDA out of memory (late)'
    const run = await addRun(project, 'big', { log: `${lines.join('\n')}\n` })
    const digest = await buildRunDigest(run)
    assert.match(digest.log.scanned, /^first 4 MiB and last 16 MiB$/u)
    const [oom] = digest.errors
    assert.equal(oom.id, 'oom')
    assert.equal(oom.count, 2)
    assert.equal(oom.first.line, 11)
    assert.equal(oom.last.line, 330_000 - 4)
    assert.match(oom.last.text, /late/u)
    assert.match(digestLines(digest).join('\n'), /read from the first 4 MiB and last 16 MiB/u)
  })
})

test('the last metrics are read from the end of a long metrics file', async () => {
  await withProject(async (project) => {
    const file = path.join(project, 'metrics.jsonl')
    const rows = Array.from({ length: 5000 }, (_, step) =>
      JSON.stringify({
        schemaVersion: 1,
        step,
        split: step % 2 ? 'val' : 'train',
        metrics: { loss: step }
      })
    )
    await writeFile(file, `${rows.join('\n')}\n{"broken"\n`)
    const last = await lastMetricRows(file)
    assert.deepEqual(
      last.map((row) => [row.split, row.step]),
      [
        ['val', 4999],
        ['train', 4998]
      ]
    )
    assert.deepEqual(await lastMetricRows(path.join(project, 'missing.jsonl')), [])
  })
})

test('run exec writes a digest beside the log: stderr tail and error hits on failure, none on success', async () => {
  await withProject(async (project) => {
    await writeFile(
      path.join(project, 'fail.js'),
      [
        'for (let i = 1; i <= 30; i++) console.error(`warn ${i}`)',
        'console.log(`ASTER_METRIC {"step":3,"split":"val","metrics":{"loss":0.5}}`)',
        'console.error("torch.cuda.OutOfMemoryError: CUDA out of memory")',
        'process.exit(3)'
      ].join('\n')
    )
    const failed = await runCli(
      ['run', 'exec', '--experiment', 'lora', '--id', 'bad', '--json', '--', 'node', 'fail.js'],
      { cwd: project }
    )
    assert.equal(failed.code, 3)
    const digest = JSON.parse(
      await readFile(path.join(project, '.aster/experiments/lora/runs/bad/digest.json'), 'utf8')
    )
    assert.equal(digest.state, 'failed')
    assert.equal(digest.exitCode, 3)
    assert.equal(digest.tail.source, 'stderr')
    assert.equal(digest.tail.lines.length, 20)
    assert.equal(digest.tail.lines.at(-1), 'torch.cuda.OutOfMemoryError: CUDA out of memory')
    assert.equal(digest.errors[0].id, 'oom')
    assert.deepEqual(digest.lastMetrics[0].metrics, { loss: 0.5 })
    assert.match(failed.stderr, /Digest: lora\/bad failed · exit 3/u)
    assert.match(failed.stderr, /More: log show --run lora\/bad/u)
    const fine = await runCli(
      ['run', 'exec', '--experiment', 'lora', '--id', 'good', '--', 'node', '-e', 'console.log(1)'],
      { cwd: project }
    )
    assert.equal(fine.code, 0)
    const good = JSON.parse(
      await readFile(path.join(project, '.aster/experiments/lora/runs/good/digest.json'), 'utf8')
    )
    assert.equal(good.state, 'succeeded')
    assert.equal(good.tail, null)
    assert.doesNotMatch(fine.stderr, /Digest:/u)
    assert.equal(await readRunDigest({ digest: path.join(project, 'nowhere.json') }), null)
  })
})

test('run finish writes a digest when the Run has a log, and run digest rebuilds one for a SLURM-linked Run', async () => {
  await withProject(async (project) => {
    const run = await addRun(project, 'slurm-1', {
      log: `step 1\nCUDA error: device-side assert\n`
    })
    await updateRunManifest(run.paths, (manifest) => ({
      ...manifest,
      job: {
        scheduler: 'slurm',
        jobId: '77',
        state: 'FAILED',
        exitCode: '1:0',
        observedAt: '2026-12-14T10:00:00Z'
      }
    }))
    const finished = await runCli(
      ['run', 'finish', '--run', 'lora/slurm-1', '--status', 'failed', '--exit-code', '1'],
      { cwd: project }
    )
    assert.equal(finished.code, 0, finished.stderr)
    const stored = await readRunDigest(run.paths)
    assert.equal(stored.state, 'failed')
    assert.equal(stored.errors[0].id, 'cuda-error')
    assert.equal(stored.slurm.jobId, '77')
    await rm(run.paths.digest)
    const rebuilt = await runCli(['run', 'digest', 'lora/slurm-1', '--json'], { cwd: project })
    assert.equal(rebuilt.code, 0, rebuilt.stderr)
    const body = JSON.parse(rebuilt.stdout)
    assert.equal(body.digest.slurm.state, 'FAILED')
    assert.ok((await stat(run.paths.digest)).isFile())
    const withoutLog = await addRun(project, 'no-log')
    await rm(withoutLog.paths.log)
    await runCli(['run', 'finish', '--run', 'lora/no-log', '--status', 'failed'], { cwd: project })
    await assert.rejects(stat(withoutLog.paths.digest), { code: 'ENOENT' })
  })
})

test('log show with no options prints the digest and the last lines; --tail and --grep print excerpts', async () => {
  await withProject(async (project) => {
    const run = await addRun(project, 'r1', {
      log: `${numbered(300, (n) => (n === 150 ? 'ERROR: loss is nan at 150' : `step ${n}`))}\n`
    })
    await updateRunManifest(run.paths, (manifest) => ({
      ...manifest,
      execution: { ...manifest.execution, state: 'failed', exitCode: 1 }
    }))
    const shown = await showRunLog(project, 'lora/r1')
    assert.equal(shown.mode, 'digest')
    assert.equal(shown.digest.errors[0].id, 'nan')
    assert.equal(shown.tail.length, 0, 'the failure tail is in the digest already')
    const text = showLogText(shown, digestLines)
    assert.match(text, /Digest: lora\/r1 failed/u)
    assert.match(text, /Last 20 log lines:/u)
    const tail = await showRunLog(project, 'lora/r1', { tail: 3 })
    assert.equal(tail.mode, 'tail')
    assert.equal(
      showLogText(tail, digestLines),
      'lora/r1 train.log: last 3 of 300 lines\n298  step 298\n299  step 299\n300  step 300'
    )
    const grep = await showRunLog(project, 'r1', { grep: 'nan at \\d+', context: 1 })
    assert.equal(
      showLogText(grep, digestLines),
      [
        'lora/r1 train.log: 1 line match /nan at \\d+/',
        '149- step 149',
        '150: ERROR: loss is nan at 150',
        '151- step 151'
      ].join('\n')
    )
    await assert.rejects(showRunLog(project, 'lora/r1', { tail: 0 }), /positive integer/u)
    await assert.rejects(showRunLog(project, 'lora/missing', {}), /Run not found/u)
    const capped = await showRunLog(project, 'lora/r1', { tail: 9999 })
    assert.equal(capped.tail.length, 200)
  })
})

test('log show says why a log is missing instead of printing nothing', async () => {
  await withProject(async (project) => {
    const run = await addRun(project, 'gone')
    await rm(run.paths.log)
    await assert.rejects(showRunLog(project, 'lora/gone', { tail: 5 }), /has no train\.log/u)
    await updateRunManifest(run.paths, (manifest) => ({
      ...manifest,
      job: { scheduler: 'slurm', jobId: '9', state: 'PENDING' }
    }))
    await assert.rejects(showRunLog(project, 'lora/gone', { grep: 'x' }), /linked to SLURM job 9/u)
    const digestOnly = await showRunLog(project, 'lora/gone')
    assert.equal(digestOnly.mode, 'digest')
    assert.equal(digestOnly.digest.slurm.jobId, '9')
    assert.equal(digestOnly.tail.length, 0)
    const elsewhere = await addRun(project, 'far')
    await rm(elsewhere.paths.log)
    await updateRunManifest(elsewhere.paths, (manifest) => ({
      ...manifest,
      launch: { host: 'cluster-node-7', cwd: '/nowhere/at/all', by: 'aster-harness' }
    }))
    await assert.rejects(showRunLog(project, 'lora/far'), /ran on cluster-node-7/u)
  })
})

test('log output is capped at 12 KB, with a note that says how to narrow it', async () => {
  await withProject(async (project) => {
    await addRun(project, 'noisy', {
      log: `${numbered(4000, (n) => `match ${n} ${'y'.repeat(200)}`)}\n`
    })
    const grep = await showRunLog(project, 'lora/noisy', { grep: 'match', tail: 200, context: 5 })
    const text = showLogText(grep, digestLines)
    assert.ok(text.length <= MAX_OUTPUT_CHARS + 200)
    assert.match(text, /output capped at 12 KB/u)
    const search = await searchRunLogs(project, 'match', { limit: 50, context: 5 })
    assert.ok(searchLogText(search).length <= MAX_OUTPUT_CHARS + 200)
  })
})

test('log search finds text across Runs, newest log first, three excerpts per Run, within the limit', async () => {
  await withProject(async (project) => {
    const older = await addRun(project, 'old-run', { log: 'start\nCUDA out of memory\nend\n' })
    const newer = await addRun(project, 'new-run', {
      log: `${numbered(60, (n) => (n % 10 === 0 ? `CUDA out of memory ${n}` : `step ${n}`))}\n`
    })
    await addRun(project, 'clean-run', { log: 'all fine\n', experiment: 'other' })
    await utimes(older.paths.log, new Date(2026, 0, 1), new Date(2026, 0, 1))
    await utimes(newer.paths.log, new Date(2026, 5, 1), new Date(2026, 5, 1))
    const found = await searchRunLogs(project, 'cuda OUT of memory', { context: 1 })
    assert.equal(found.runsWithLogs, 3)
    assert.deepEqual(
      found.results.map((item) => [item.ref, item.blocks.length, item.matches]),
      [
        ['lora/new-run', 3, 4],
        ['lora/old-run', 1, 1]
      ]
    )
    assert.equal(found.results[0].moreMatches, true)
    assert.equal(found.excerpts, 4)
    const limited = await searchRunLogs(project, 'cuda out of memory', { limit: 2 })
    assert.equal(limited.excerpts, 2)
    assert.equal(limited.truncated, true)
    const one = await searchRunLogs(project, 'cuda', { run: 'lora/old-run' })
    assert.deepEqual(
      one.results.map((item) => item.ref),
      ['lora/old-run']
    )
    const regex = await searchRunLogs(project, '/memory (10|20)$/', { run: 'lora/new-run' })
    assert.equal(regex.regex, true)
    assert.equal(regex.matches, 2)
    const none = await searchRunLogs(project, 'no such text anywhere')
    assert.match(searchLogText(none), /Nothing found/u)
    const text = searchLogText(found)
    assert.match(text, /^"cuda OUT of memory": 5\+ matches in 2 of 3 Run logs/u)
    assert.match(text, /== lora\/new-run train\.log: 4\+ matches/u)
    assert.match(text, /^ 9- step 9$/mu)
    assert.match(text, /^10: CUDA out of memory 10$/mu)
    await assert.rejects(searchRunLogs(project, ''), /non-empty/u)
  })
})

test('the log commands print text and JSON through the harness CLI', async () => {
  await withProject(async (project) => {
    await addRun(project, 'cli-run', {
      log: `${numbered(30, (n) => (n === 12 ? 'Traceback (most recent call last):' : `s ${n}`))}\n`
    })
    const tail = await runCli(['log', 'show', '--run', 'lora/cli-run', '--tail', '2'], {
      cwd: project
    })
    assert.equal(tail.code, 0, tail.stderr)
    assert.equal(tail.stdout, 'lora/cli-run train.log: last 2 of 30 lines\n29  s 29\n30  s 30\n')
    const json = await runCli(['log', 'search', 'traceback', '--json'], { cwd: project })
    const body = JSON.parse(json.stdout)
    assert.equal(body.ok, true)
    assert.equal(body.results[0].blocks[0].lines.find((line) => line.match).n, 12)
    const missing = await runCli(['log', 'show', '--run', 'lora/nope', '--json'], { cwd: project })
    assert.equal(missing.code, 1)
    assert.equal(JSON.parse(missing.stdout).error.code, 'run_not_found')
    const usage = await runCli(['log', 'show'], { cwd: project })
    assert.equal(usage.code, 1)
    assert.match(usage.stderr, /--run is required/u)
  })
})
