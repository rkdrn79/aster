import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { readCatalog, setSharedCatalogRead } from '../../research-harness/research-catalog.mjs'
import {
  indexedRecord,
  installResearchRunIndexForHarness,
  readIndexedCatalog,
  resetResearchRunIndexesForTests,
  runIndexStats
} from './research-run-index'
import {
  RUN_INDEX_TERMINAL_RECHECK_MS,
  RUN_INDEX_YIELD_EVERY,
  type RunIndexClock
} from './research-run-index-reader'

const catalogShape = z.object({
  experiments: z.array(
    z.object({ slug: z.string(), runs: z.array(z.object({ id: z.string(), name: z.string() })) })
  )
})
type CatalogShape = z.infer<typeof catalogShape>

// Why files dated in the past: a file changed within the last two seconds is always re-read, so
// the tests age every file and folder they write.
const AGED_SECONDS = 600

let project: string
let now: number
let yields: number

function age(target: string, secondsAgo = AGED_SECONDS): void {
  const at = now / 1000 - secondsAgo
  utimesSync(target, at, at)
}

function experimentRoot(slug = 'sweep'): string {
  return join(project, '.aster', 'experiments', slug)
}

function writeRun(id: string, state: string, name = id, secondsAgo = AGED_SECONDS): void {
  const dir = join(experimentRoot(), 'runs', id)
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'run.json')
  writeFileSync(
    file,
    JSON.stringify({
      schemaVersion: 1,
      externalRunId: id,
      name,
      execution: { state },
      harness: { createdAt: `2026-12-01T00:00:0${id.slice(-1)}.000Z` }
    })
  )
  age(file, secondsAgo)
  age(dir, secondsAgo)
}

// Why keep the raw object too: a read that found nothing changed hands back the same one.
const raws = new WeakMap<CatalogShape, unknown>()

async function catalog(): Promise<CatalogShape> {
  const raw = await readIndexedCatalog(project)
  const parsed = catalogShape.parse(raw)
  raws.set(parsed, raw)
  return parsed
}

function runNames(read: CatalogShape): string[] {
  return read.experiments.flatMap((experiment) => experiment.runs.map((run) => run.name))
}

beforeEach(() => {
  now = Date.now()
  yields = 0
  const clock: RunIndexClock = {
    now: () => now,
    yieldToLoop: () => {
      yields += 1
      return new Promise<void>((resolve) => setImmediate(resolve))
    }
  }
  resetResearchRunIndexesForTests(clock)
  project = mkdtempSync(join(tmpdir(), 'aster-run-index-'))
  mkdirSync(join(experimentRoot(), 'runs'), { recursive: true })
  writeFileSync(
    join(project, '.aster', 'project.json'),
    JSON.stringify({ schemaVersion: 2, manuscript: { source: 'paper/main.tex' } })
  )
  writeFileSync(
    join(experimentRoot(), 'experiment.json'),
    JSON.stringify({ schemaVersion: 1, slug: 'sweep', name: 'Sweep', createdAt: '2026-12-01' })
  )
  writeRun('run-1', 'succeeded')
  writeRun('run-2', 'failed')
  writeRun('run-3', 'running')
  for (const target of [
    join(project, '.aster', 'project.json'),
    join(experimentRoot(), 'experiment.json'),
    join(experimentRoot(), 'runs'),
    experimentRoot(),
    join(project, '.aster', 'experiments')
  ]) {
    age(target)
  }
})

afterEach(() => {
  setSharedCatalogRead(null)
  resetResearchRunIndexesForTests()
  rmSync(project, { recursive: true, force: true })
})

describe('the Run index', () => {
  it('reads each run.json once, then only stats the Runs that have not finished', async () => {
    const first = await catalog()
    expect(runNames(first)).toEqual(['run-1', 'run-2', 'run-3'])
    expect(runIndexStats(project)?.reads).toBe(4)

    const second = await catalog()
    expect(raws.get(second)).toBe(raws.get(first))
    expect(runIndexStats(project)).toMatchObject({ reads: 0, listings: 0 })
    // Two folders and experiment.json plus the one running Run; the finished ones are skipped.
    expect(runIndexStats(project)?.stats).toBe(4)
  })

  it('re-reads a run.json when its size or mtime changes', async () => {
    await catalog()
    writeRun('run-3', 'running', 'renamed while running', AGED_SECONDS - 5)
    expect(runNames(await catalog())).toContain('renamed while running')
    expect(runIndexStats(project)?.reads).toBe(1)
  })

  it('notices added and removed Runs through the runs folder', async () => {
    await catalog()
    writeRun('run-4', 'running')
    age(join(experimentRoot(), 'runs'), AGED_SECONDS - 10)
    expect(runNames(await catalog())).toEqual(['run-1', 'run-2', 'run-3', 'run-4'])

    rmSync(join(experimentRoot(), 'runs', 'run-1'), { recursive: true })
    age(join(experimentRoot(), 'runs'), AGED_SECONDS - 20)
    const after = await catalog()
    expect(runNames(after)).toEqual(['run-2', 'run-3', 'run-4'])
    const gone = join(experimentRoot(), 'runs', 'run-1', 'run.json')
    expect(indexedRecord(project, gone, 1024 * 1024)).toBeNull()
  })

  it('keeps a finished Run as read until its slow recheck is due', async () => {
    await catalog()
    writeRun('run-1', 'succeeded', 'renamed after it finished', AGED_SECONDS - 5)
    expect(runNames(await catalog())).toContain('run-1')

    now += RUN_INDEX_TERMINAL_RECHECK_MS
    expect(runNames(await catalog())).toContain('renamed after it finished')
  })

  it('re-reads a file changed within the last two seconds even when its stat looks the same', async () => {
    writeRun('run-3', 'running', 'first', 0)
    await catalog()
    writeRun('run-3', 'running', 'other', 0)
    expect(runNames(await catalog())).toContain('other')
  })

  it('shares one scan among callers that arrive while it runs', async () => {
    const [left, right] = await Promise.all([catalog(), catalog()])
    expect(raws.get(left)).toBe(raws.get(right))
    expect(runIndexStats(project)?.reads).toBe(4)
  })

  it('yields to the event loop every few dozen files', async () => {
    for (let index = 10; index < 10 + RUN_INDEX_YIELD_EVERY * 2; index += 1) {
      writeRun(`run-${index}`, 'succeeded')
    }
    age(join(experimentRoot(), 'runs'))
    let tickedDuringScan = false
    setImmediate(() => {
      tickedDuringScan = true
    })
    const scan = catalog()
    expect(tickedDuringScan).toBe(false)
    await scan
    expect(tickedDuringScan).toBe(true)
    expect(yields).toBeGreaterThanOrEqual(2)
  })

  it('serves a run.json the latest scan read to the readers after it', async () => {
    await catalog()
    const file = join(experimentRoot(), 'runs', 'run-3', 'run.json')
    expect(indexedRecord(project, file, 1024 * 1024)?.value).toMatchObject({
      execution: { state: 'running' }
    })
    expect(indexedRecord(project, file, 8)).toBeNull()
  })

  it('serves harness code a copy from the index once the host installs it', async () => {
    installResearchRunIndexForHarness()
    const first = catalogShape.parse(await readCatalog(project))
    first.experiments[0]?.runs.pop()
    const second = catalogShape.parse(await readCatalog(project))
    expect(runNames(second)).toEqual(['run-1', 'run-2', 'run-3'])
    expect(runIndexStats(project)?.reads).toBe(0)
  })
})
