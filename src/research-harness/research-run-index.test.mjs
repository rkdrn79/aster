import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, utimes, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  readCatalog,
  readCatalogView,
  setSharedCatalogRead,
  withCatalogSnapshot
} from './research-catalog.mjs'
import { ASTER_GITIGNORE, localStatePaths } from './research-layout.mjs'
import {
  flushRunIndexes,
  installRunIndexForHarness,
  readIndexedCatalog,
  resetRunIndexesForTests,
  runIndexStats
} from './research-run-index.mjs'
import { runIndexFile, saveRunIndexRecords } from './research-run-index-store.mjs'

const cli = path.join(import.meta.dirname, 'cli.mjs')
// Why aged: a file changed within the last two seconds is always read again, never trusted.
const AGED_SECONDS = 600

async function age(target, secondsAgo = AGED_SECONDS) {
  const at = Date.now() / 1000 - secondsAgo
  await utimes(target, at, at)
}

async function writeRun(project, id, state, { name = id, startedAt, secondsAgo } = {}) {
  const dir = path.join(project, '.aster', 'experiments', 'sweep', 'runs', id)
  await mkdir(dir, { recursive: true })
  const file = path.join(dir, 'run.json')
  await writeFile(
    file,
    JSON.stringify({
      schemaVersion: 1,
      externalRunId: id,
      name,
      execution: { state, exitCode: state === 'succeeded' ? 0 : null },
      launch: { startedAt: startedAt ?? '2026-12-01T00:00:00.000Z' },
      harness: { createdAt: startedAt ?? '2026-12-01T00:00:00.000Z' }
    })
  )
  await age(file, secondsAgo)
  await age(dir, secondsAgo)
}

async function withProject(runs, task) {
  const project = await realpath(await mkdtemp(path.join(os.tmpdir(), 'aster-run-index-')))
  try {
    const experiment = path.join(project, '.aster', 'experiments', 'sweep')
    await mkdir(path.join(experiment, 'runs'), { recursive: true })
    await writeFile(
      path.join(project, '.aster', 'project.json'),
      JSON.stringify({ schemaVersion: 2, manuscript: { source: 'paper/main.tex' } })
    )
    await writeFile(
      path.join(experiment, 'experiment.json'),
      JSON.stringify({ schemaVersion: 1, slug: 'sweep', name: 'Sweep', createdAt: '2026-12-01' })
    )
    for (let index = 0; index < runs; index += 1) {
      const minute = String(index % 60).padStart(2, '0')
      await writeRun(project, `run-${String(index).padStart(3, '0')}`, 'succeeded', {
        startedAt: `2026-12-01T${String(Math.floor(index / 60)).padStart(2, '0')}:${minute}:00.000Z`
      })
    }
    for (const target of [
      path.join(project, '.aster', 'project.json'),
      path.join(experiment, 'experiment.json'),
      path.join(experiment, 'runs'),
      experiment,
      path.join(project, '.aster', 'experiments')
    ]) {
      await age(target)
    }
    await task(project)
  } finally {
    setSharedCatalogRead(null)
    resetRunIndexesForTests()
    await rm(project, { recursive: true, force: true })
  }
}

function runCli(args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cli, ...args, '--json'], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('close', (code) => resolve({ code, stderr, body: JSON.parse(stdout || '{}') }))
  })
}

test('the on-disk index lives in the git-ignored local folder', () => {
  const project = path.join(os.tmpdir(), 'some-project')
  assert.equal(path.dirname(runIndexFile(project)), localStatePaths(project).root)
  assert.match(ASTER_GITIGNORE, /^local\/$/mu)
})

test('a new process starts from the saved index and only stats unchanged Runs', async () => {
  await withProject(5, async (project) => {
    installRunIndexForHarness({ persist: true })
    const first = await readCatalog(project)
    assert.equal(first.experiments[0].runs.length, 5)
    assert.equal(runIndexStats(project).reads, 6)
    await flushRunIndexes()
    const saved = JSON.parse(await readFile(runIndexFile(project), 'utf8'))
    assert.ok(saved.records['.aster/experiments/sweep/runs/run-000/run.json'])

    // A fresh process: the saved records are stat'ed, not read; a changed Run is read again.
    resetRunIndexesForTests()
    await writeRun(project, 'run-002', 'failed', { name: 'changed', secondsAgo: AGED_SECONDS - 5 })
    const second = await readIndexedCatalog(project)
    assert.equal(runIndexStats(project).reads, 1)
    assert.equal(second.experiments[0].runs.find((run) => run.id === 'run-002').name, 'changed')
  })
})

test('a stale or broken saved index costs re-reads, never a wrong catalog', async () => {
  await withProject(3, async (project) => {
    installRunIndexForHarness({ persist: true })
    const file = path.join(project, '.aster', 'experiments', 'sweep', 'runs', 'run-001', 'run.json')
    // Another process saved a record whose stat no longer matches the file.
    await saveRunIndexRecords(project, [
      [
        file,
        {
          signature: '1:2:3:4',
          size: 2,
          read: { value: { externalRunId: 'run-001', name: 'stale' } }
        }
      ]
    ])
    const read = await readCatalogView(project)
    assert.equal(read.experiments[0].runs[1].name, 'run-001')

    resetRunIndexesForTests()
    await writeFile(runIndexFile(project), '{ not json')
    const again = await readCatalogView(project)
    assert.deepEqual(
      again.experiments[0].runs.map((run) => run.id),
      ['run-000', 'run-001', 'run-002']
    )
    assert.equal(runIndexStats(project).reads, 4)
  })
})

test('concurrent CLI processes share the index file and agree on the catalog', async () => {
  await withProject(12, async (project) => {
    const results = await Promise.all(
      Array.from({ length: 4 }, () => runCli(['run', 'list', '--experiment', 'sweep'], project))
    )
    for (const result of results) {
      assert.equal(result.code, 0, result.stderr)
      assert.equal(result.body.runs.length, 12)
    }
    const saved = JSON.parse(await readFile(runIndexFile(project), 'utf8'))
    assert.equal(Object.keys(saved.records).filter((key) => key.endsWith('/run.json')).length, 12)
  })
})

test('the state brief names the latest Runs of a big Experiment and counts the rest', async () => {
  await withProject(45, async (project) => {
    await writeRun(project, 'run-live', 'running', { startedAt: '2026-11-01T00:00:00.000Z' })
    await age(path.join(project, '.aster', 'experiments', 'sweep', 'runs'))
    const { code, stderr, body } = await runCli(['state', 'brief'], project)
    assert.equal(code, 0, stderr)
    const [sweep] = body.brief.experiments
    assert.equal(sweep.runCount, 46)
    assert.deepEqual(sweep.states, { succeeded: 45, running: 1 })
    assert.equal(sweep.runs.length, 30)
    assert.equal(sweep.runsLeftOut, 16)
    // The running Run is kept even though it is the oldest; the rest are the latest.
    assert.ok(sweep.runs.some((run) => run.id === 'run-live'))
    assert.ok(sweep.runs.some((run) => run.id === 'run-044'))
    assert.ok(!sweep.runs.some((run) => run.id === 'run-000'))
    assert.match(body.markdown, /46 Runs: 45 succeeded · 1 running/u)
    assert.match(body.markdown, /16 older Runs left out \(all: `aster research run list/u)
    assert.deepEqual(body.brief.trimmed.unread, [])
  })
})

test('a brief out of time says what it left out and still exits cleanly', async () => {
  await withProject(3, async (project) => {
    const started = Date.now()
    const { code, stderr, body } = await runCli(
      ['state', 'brief', '--time-budget-ms', '0'],
      project
    )
    assert.equal(code, 0, stderr)
    assert.ok(Date.now() - started < 5000)
    assert.ok(body.brief.trimmed.unread.includes('the catalog'))
    assert.match(body.markdown, /Truncated: the brief stopped at its 0 ms budget/u)
  })
})

test('read-only work inside a snapshot reads the catalog once', async () => {
  await withProject(2, async (project) => {
    installRunIndexForHarness()
    const [first, second] = await withCatalogSnapshot(async () => {
      const before = await readCatalogView(project)
      await writeRun(project, 'run-new', 'running')
      await age(path.join(project, '.aster', 'experiments', 'sweep', 'runs'), AGED_SECONDS - 30)
      return [before, await withCatalogSnapshot(() => readCatalogView(project))]
    })
    assert.equal(second, first)
    assert.equal(first.experiments[0].runs.length, 2)
    const after = await readCatalogView(project)
    assert.equal(after.experiments[0].runs.length, 3)
  })
})
