// A research watch outlives the server process that checks it: a managed server update stops orcad
// and starts the new build, whose start picks the saved watches up and keeps checking them.

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { researchRunWatchDocumentSchema } from '../../shared/research/research-run-watch'
import type { ResearchWatchRuntime } from './research-run-watch-delivery'

const fixture = vi.hoisted(() => ({ directory: '' }))
vi.mock('../persistence/loading-store/user-data-path', () => ({
  getCanonicalUserDataPath: () => fixture.directory
}))

const prompts: string[] = []
const runtime: ResearchWatchRuntime = {
  getTerminalAgentStatus: async () => ({ isRunningAgent: true, status: 'idle' }),
  waitForTerminal: async () => ({ satisfied: true }),
  sendTerminalAgentPrompt: async (_handle, text, options) => {
    await options.beforeWrite?.('pty-1')
    prompts.push(text)
    return { accepted: true }
  },
  resolveTerminalPane: () => ({ handle: 'term_1' }),
  dispatchPluginNotification: async () => ({ delivered: true })
}

let project = ''
let runDir = ''

function manifest(state: string): string {
  return `${JSON.stringify({
    schemaVersion: 1,
    externalRunId: 'seed-1',
    execution: {
      state,
      reportedBy: 'manifest',
      observedAt: new Date().toISOString(),
      exitCode: state === 'failed' ? 1 : null,
      source: 'aster-harness'
    }
  })}\n`
}

beforeEach(async () => {
  fixture.directory = await mkdtemp(join(tmpdir(), 'aster-watch-restart-data-'))
  project = await mkdtemp(join(tmpdir(), 'aster-watch-restart-project-'))
  runDir = join(project, 'research', 'experiments', 'sweep', 'runs', 'seed-1')
  await mkdir(runDir, { recursive: true })
  await writeFile(join(project, 'research', 'project.json'), '{"schemaVersion":1}')
  await writeFile(join(runDir, 'run.json'), manifest('running'))
  prompts.length = 0
})

afterEach(async () => {
  await rm(fixture.directory, { recursive: true, force: true })
  await rm(project, { recursive: true, force: true })
})

it('keeps checking a saved watch after the server process that created it is replaced', async () => {
  // The outgoing server: an agent creates the watch, and its service checks it once.
  const outgoing = await import('./research-run-watch-service')
  outgoing.startResearchRunWatchService(() => runtime)
  const { createResearchRunWatch } = await import('./research-run-agent-api')
  const { watch } = await createResearchRunWatch({
    run: 'sweep/seed-1',
    cwd: runDir,
    on: ['failed'],
    owner: { terminalHandle: 'term_1' }
  })
  await outgoing.runResearchRunWatchPass()
  expect(prompts).toEqual([])

  // The update: a new process loads every module afresh. The Run fails while it starts.
  vi.resetModules()
  await writeFile(join(runDir, 'run.json'), manifest('failed'))
  const incoming = await import('./research-run-watch-service')
  expect(incoming).not.toBe(outgoing)
  expect(incoming.researchWatchLastCheckedAt(watch.id)).toBeNull()
  incoming.startResearchRunWatchService(() => runtime)
  await incoming.runResearchRunWatchPass()

  expect(incoming.researchWatchLastCheckedAt(watch.id)).not.toBeNull()
  const saved = researchRunWatchDocumentSchema.parse(
    JSON.parse(await readFile(join(fixture.directory, 'research', 'run-watches.json'), 'utf8'))
  ).watches
  expect(
    saved.find((entry) => entry.id === watch.id)?.fired.map((event) => event.condition)
  ).toEqual(['failed'])
})
