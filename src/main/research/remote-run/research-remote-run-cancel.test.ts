import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { createLocalHostOps } from './research-host-ops'
import { cancelRemoteRun } from './research-remote-run-cancel'
import { homeRunFiles } from './research-remote-run-home'
import { fakeDeps, makeWorld, sample, withAnswers } from './research-remote-run.test-support'

const roots: string[] = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
})

function world(remote: Record<string, unknown>, state = 'running') {
  const { root, project } = makeWorld()
  roots.push(root)
  const files = homeRunFiles({ project, root: '.aster', experiment: 'lora', runId: 'run-1' })
  mkdirSync(files.dir, { recursive: true })
  writeFileSync(
    files.manifest,
    JSON.stringify({ execution: { state }, remote: { server: 'Beta', ...remote } })
  )
  const commands: string[] = []
  const beta = withAnswers(
    createLocalHostOps('Beta'),
    (command) => {
      if (command.startsWith('ps -o args=')) {
        return command.includes('-p 777')
          ? 'node /h/cli.mjs run exec --id run-1 -- python t.py\n'
          : 'bash\n'
      }
      return command.startsWith('scancel') || command.startsWith('kill')
        ? ''
        : { fail: 'unexpected' }
    },
    commands
  )
  const deps = fakeDeps({
    servers: [{ target: { id: 'ssh-beta', label: 'Beta' }, sample: sample(), ops: beta }]
  })
  return { deps, commands, request: { project, experiment: 'lora', runId: 'run-1' } }
}

describe('cancelling a Run the desktop carried to another server', () => {
  it('cancels a SLURM job with scancel on that server', async () => {
    const { deps, commands, request } = world({
      targetId: 'ssh-beta',
      phase: 'queued',
      launcher: 'slurm',
      jobId: '4242'
    })
    await expect(cancelRemoteRun(deps, request)).resolves.toMatchObject({
      route: 'desktop',
      state: 'cancelling',
      how: 'scancel'
    })
    expect(commands).toEqual([expect.stringContaining('scancel')])
  })

  it('signals a detached harness only while the pid is still that Run', async () => {
    const live = world({ targetId: 'ssh-beta', phase: 'running', launcher: 'detached', pid: 777 })
    await expect(cancelRemoteRun(live.deps, live.request)).resolves.toMatchObject({
      state: 'cancelling',
      how: 'signal'
    })
    expect(live.commands.at(-1)).toMatch(/^kill -TERM/)
    const reused = world({
      targetId: 'ssh-beta',
      phase: 'running',
      launcher: 'detached',
      pid: 778
    })
    await expect(cancelRemoteRun(reused.deps, reused.request)).resolves.toMatchObject({
      state: 'already-ended'
    })
    expect(reused.commands.some((command) => command.startsWith('kill'))).toBe(false)
  })

  it('leaves an ended Run alone, and a relay Run to its home server', async () => {
    const ended = world({ phase: 'ended', launcher: 'detached', pid: 777 }, 'succeeded')
    await expect(cancelRemoteRun(ended.deps, ended.request)).resolves.toMatchObject({
      state: 'already-ended'
    })
    const relayed = world({ phase: 'running', route: 'relay', mirror: 'mir_abcdefghijkl' })
    await expect(cancelRemoteRun(relayed.deps, relayed.request)).rejects.toThrow(
      /its home server cancels it/
    )
  })
})
