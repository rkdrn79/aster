import { describe, expect, it, vi } from 'vitest'
import type { ServerAutoUpdateMode } from '../../../shared/server-auto-update'
import { ServerAutoUpdateScheduler } from './server-auto-update-scheduler'
import type {
  ScheduledServerUpdate,
  ServerAutoUpdateSchedulerDeps,
  ServerVersionCheck
} from './server-auto-update-policy'

const OLD = '0.1.0+db14881a735c'
const NEW = '0.1.0+5ac1e0ffee00'

function harness(versions: ServerVersionCheck, mode: ServerAutoUpdateMode = 'idle') {
  const timers: number[] = []
  const update = vi.fn<ServerAutoUpdateSchedulerDeps['update']>(
    async (): Promise<ScheduledServerUpdate> => ({
      outcome: 'updated',
      activeVersion: NEW,
      previousVersion: OLD
    })
  )
  const chats = vi.fn(async () => ({ busy: [], waiting: [], background: [], recent: [] }))
  const traces: string[] = []
  const scheduler = new ServerAutoUpdateScheduler({
    now: () => new Date('2026-12-26T10:00:00.000Z'),
    setTimer: (_run, ms) => {
      timers.push(ms)
      return () => undefined
    },
    hosts: () => [
      {
        environmentId: 'env-1',
        sshTargetId: 'ssh-1',
        hostLabel: 'Build box',
        mode,
        modeSource: 'global'
      }
    ],
    versions: vi.fn(async () => versions),
    chats,
    update,
    resume: vi.fn(async () => ({ continued: 0, told: 0 })),
    publish: () => undefined,
    trace: (event) => traces.push(event)
  })
  return { scheduler, update, chats, timers, traces, status: () => scheduler.statuses()[0]! }
}

const sameCode: ServerVersionCheck = {
  state: 'current',
  activeVersion: OLD,
  bundledVersion: NEW,
  sameCode: true
}

describe('a host on the same server code as this app', () => {
  it.each<ServerAutoUpdateMode>(['idle', 'ask'])(
    'reads as up to date in %s mode, with nothing scheduled, asked or restarted',
    async (mode) => {
      const h = harness(sameCode, mode)
      await h.scheduler.check('env-1', 'startup')
      expect(h.status()).toMatchObject({
        phase: 'up-to-date',
        activeVersion: OLD,
        bundledVersion: NEW,
        sameServerCode: true,
        updateAvailable: false
      })
      expect(h.status().wait).toBeUndefined()
      expect(h.chats).not.toHaveBeenCalled()
      expect(h.update).not.toHaveBeenCalled()
      expect(h.timers).toEqual([])
      expect(h.traces).toEqual([])
    }
  )

  it('reports a real update as available', async () => {
    const h = harness({ state: 'due', activeVersion: OLD, bundledVersion: NEW }, 'ask')
    await h.scheduler.check('env-1', 'startup')
    expect(h.status()).toMatchObject({
      phase: 'waiting',
      updateAvailable: true,
      sameServerCode: false
    })
  })

  it('still updates on Update now, and then reads as plainly current', async () => {
    const h = harness(sameCode)
    await h.scheduler.check('env-1', 'startup')
    await expect(h.scheduler.updateNow('env-1')).resolves.toMatchObject({ outcome: 'updated' })
    expect(h.update).toHaveBeenCalledWith('env-1', expect.objectContaining({ intent: 'now' }))
    expect(h.status()).toMatchObject({
      phase: 'updated',
      activeVersion: NEW,
      sameServerCode: false,
      updateAvailable: false
    })
  })

  it('names the same code when an update run finds nothing to change', async () => {
    const h = harness({ state: 'due', activeVersion: OLD, bundledVersion: NEW })
    h.update.mockResolvedValue({ outcome: 'current', activeVersion: null, sameCode: true })
    await h.scheduler.check('env-1', 'startup')
    expect(h.status()).toMatchObject({ phase: 'up-to-date', sameServerCode: true })
  })
})
