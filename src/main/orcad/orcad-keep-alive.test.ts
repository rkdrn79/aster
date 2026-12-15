import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrcadIdleExitMonitor } from './orcad-idle-exit-monitor'
import {
  createOrcadKeepAliveGovernor,
  ORCAD_KEEP_ALIVE_CAPS_MS,
  registerOrcadKeepAliveReason,
  registeredOrcadKeepAliveReasons,
  type OrcadKeepAliveName,
  type OrcadKeepAliveReason
} from './orcad-keep-alive'
import { createOrcadIdleProbes, type OrcadManagedIdleExitPorts } from './orcad-managed-idle-exit'

// What keeps a desktop-launched orcad up with the Mac closed (docs/ASTER-MAC-OFF.md D3): each
// reason counts as busy, and each runs out under its cap so a stuck one cannot hold a server for ever.

const HOUR = 60 * 60_000

let userData: string
let relay: { relayHost: string | null; devices: unknown[] } | null = null
let heldBusy = false
let slurmLinks: { closedAt: string | null }[] = []
let remoteRuns: { mirrorId?: string }[] = []

vi.mock('../../shared/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => userData })
}))
vi.mock('../runtime/phone-relay-control', () => ({
  requirePhoneRelayControl: () => {
    if (!relay) {
      throw new Error('no relay control')
    }
    return {
      status: () => ({ relayHost: relay?.relayHost ?? null }),
      devices: () => ({ devices: relay?.devices ?? [] })
    }
  }
}))
vi.mock('../research/research-gpu-held-signals', () => ({
  researchGpuHeldJobsKeepHostBusy: () => heldBusy
}))
vi.mock('../research/research-slurm-run-links', () => ({
  readResearchSlurmRunLinks: async () => ({ links: slurmLinks })
}))
vi.mock('../research/remote-run/research-remote-run-store', () => ({
  readResearchRemoteActiveRuns: async () => remoteRuns
}))

const { orcadFileBackedKeepAliveReasons } = await import('./orcad-keep-alive-sources')

function reason(
  name: OrcadKeepAliveName,
  busy: () => boolean | Promise<boolean>
): OrcadKeepAliveReason {
  return { name, busy }
}

function clockRig(reasons: OrcadKeepAliveReason[]) {
  let now = 1_000_000
  let clientAt = 0
  const logs: string[] = []
  const governor = createOrcadKeepAliveGovernor({
    reasons: () => reasons,
    lastClientActivityAt: () => clientAt,
    now: () => now,
    log: (line) => logs.push(line)
  })
  return {
    governor,
    logs,
    advance: (ms: number) => {
      now += ms
    },
    client: () => {
      clientAt = now
    }
  }
}

beforeEach(() => {
  userData = mkdtempSync(join(tmpdir(), 'orcad-keep-alive-'))
  relay = null
  heldBusy = false
  slurmLinks = []
  remoteRuns = []
})

afterEach(() => {
  rmSync(userData, { recursive: true, force: true })
})

describe('the caps', () => {
  it('names every reason with a bounded hold', () => {
    expect(ORCAD_KEEP_ALIVE_CAPS_MS).toEqual({
      'phone-access': 72 * HOUR,
      'phone-alerts': 72 * HOUR,
      'mirror-runs': 7 * 24 * HOUR,
      'slurm-links': 7 * 24 * HOUR,
      graphs: 7 * 24 * HOUR,
      'held-jobs': 24 * HOUR,
      workers: 12 * HOUR
    })
    // Every cap is finite and longer than the 15 minute quiet period it extends.
    for (const cap of Object.values(ORCAD_KEEP_ALIVE_CAPS_MS)) {
      expect(cap).toBeGreaterThan(15 * 60_000)
      expect(Number.isFinite(cap)).toBe(true)
    }
  })
})

describe('the governor', () => {
  it('reads a reason that is busy as busy and one that is not as idle', async () => {
    const { governor } = clockRig([])
    expect(await governor.verdict(reason('workers', () => true))).toBe('busy')
    expect(await governor.verdict(reason('workers', () => false))).toBe('idle')
  })

  it('stops holding the host when the cap runs out, and says so once', async () => {
    const stuck = reason('held-jobs', () => true)
    const { governor, advance, logs } = clockRig([stuck])
    expect(await governor.verdict(stuck)).toBe('busy')
    advance(ORCAD_KEEP_ALIVE_CAPS_MS['held-jobs'] - 1)
    expect(await governor.verdict(stuck)).toBe('busy')
    advance(1)
    expect(await governor.verdict(stuck)).toBe('idle')
    advance(HOUR)
    expect(await governor.verdict(stuck)).toBe('idle')
    expect(logs).toHaveLength(1)
    expect(logs[0]).toContain('held-jobs')
  })

  it('counts the cap from the last client request: a person who checks in holds the host again', async () => {
    const relayReason = reason('phone-access', () => true)
    const { governor, advance, client } = clockRig([relayReason])
    expect(await governor.verdict(relayReason)).toBe('busy')
    advance(ORCAD_KEEP_ALIVE_CAPS_MS['phone-access'] + 1)
    expect(await governor.verdict(relayReason)).toBe('idle')
    client()
    expect(await governor.verdict(relayReason)).toBe('busy')
    advance(ORCAD_KEEP_ALIVE_CAPS_MS['phone-access'] - 1)
    expect(await governor.verdict(relayReason)).toBe('busy')
    advance(2)
    expect(await governor.verdict(relayReason)).toBe('idle')
  })

  it('starts a new hold when a reason ends and begins again', async () => {
    let busy = true
    const workers = reason('workers', () => busy)
    const { governor, advance } = clockRig([workers])
    await governor.verdict(workers)
    advance(ORCAD_KEEP_ALIVE_CAPS_MS.workers - 1)
    busy = false
    expect(await governor.verdict(workers)).toBe('idle')
    advance(5 * HOUR)
    busy = true
    expect(await governor.verdict(workers)).toBe('busy')
    advance(ORCAD_KEEP_ALIVE_CAPS_MS.workers - 1)
    expect(await governor.verdict(workers)).toBe('busy')
  })

  it('counts a reason that cannot answer as busy, but under the same cap', async () => {
    const broken = reason('mirror-runs', () => {
      throw new Error('the file cannot be read')
    })
    const { governor, advance } = clockRig([broken])
    expect(await governor.verdict(broken)).toBe('busy')
    advance(ORCAD_KEEP_ALIVE_CAPS_MS['mirror-runs'])
    expect(await governor.verdict(broken)).toBe('idle')
  })

  it('gives one probe per reason in a stable order, and reads a reason registered later', async () => {
    const reasons: OrcadKeepAliveReason[] = []
    const governor = createOrcadKeepAliveGovernor({
      reasons: () => reasons,
      lastClientActivityAt: () => 0
    })
    const probes = governor.probes()
    expect(probes.map((probe) => probe.name)).toEqual([
      'keep-alive:phone-access',
      'keep-alive:phone-alerts',
      'keep-alive:mirror-runs',
      'keep-alive:slurm-links',
      'keep-alive:graphs',
      'keep-alive:held-jobs',
      'keep-alive:workers'
    ])
    const workers = probes.find((probe) => probe.name === 'keep-alive:workers')!
    expect(await workers.read()).toBe('idle')
    reasons.push(reason('workers', () => true))
    expect(await workers.read()).toBe('busy')
  })

  it('lets a service register and remove its own reason', () => {
    const off = registerOrcadKeepAliveReason(reason('graphs', () => true))
    expect(registeredOrcadKeepAliveReasons().map((entry) => entry.name)).toContain('graphs')
    off()
    expect(registeredOrcadKeepAliveReasons().map((entry) => entry.name)).not.toContain('graphs')
  })
})

describe('what counts as busy', () => {
  const reasons = () => orcadFileBackedKeepAliveReasons({ userDataPath: userData })
  const busyOf = (name: OrcadKeepAliveName) =>
    Promise.resolve(
      reasons()
        .find((entry) => entry.name === name)!
        .busy()
    )

  it('phone access: the relay is on and a phone is paired through it', async () => {
    expect(await busyOf('phone-access')).toBe(false)
    relay = { relayHost: 'relay.example.com', devices: [] }
    expect(await busyOf('phone-access')).toBe(false)
    relay = { relayHost: 'relay.example.com', devices: [{ deviceId: 'phone-1' }] }
    expect(await busyOf('phone-access')).toBe(true)
    relay = { relayHost: null, devices: [{ deviceId: 'phone-1' }] }
    expect(await busyOf('phone-access')).toBe(false)
  })

  it('phone alerts: a phone is subscribed, and an unreadable file cannot say no', async () => {
    expect(await busyOf('phone-alerts')).toBe(false)
    const file = join(userData, 'phone-notify-subscriptions.json')
    writeFileSync(
      file,
      JSON.stringify({
        v: 1,
        subscriptions: [
          {
            deviceId: 'phone-1',
            endpoint: 'https://web.push.apple.com/abc',
            p256dh: 'k',
            auth: 'a',
            subject: 'https://aster.example',
            vapidPublicKey: 'v',
            createdAt: 1
          }
        ]
      })
    )
    expect(await busyOf('phone-alerts')).toBe(true)
    writeFileSync(file, JSON.stringify({ v: 1, subscriptions: [] }))
    expect(await busyOf('phone-alerts')).toBe(false)
  })

  it('mirror Runs: one this server carries home, or one it runs for a mirror, has not ended', async () => {
    expect(await busyOf('mirror-runs')).toBe(false)
    remoteRuns = [{}]
    expect(await busyOf('mirror-runs')).toBe(false)
    remoteRuns = [{ mirrorId: 'mir_abcdefghijkl' }]
    expect(await busyOf('mirror-runs')).toBe(true)
    remoteRuns = []
    const file = join(userData, 'research-mirror-runs.json')
    writeFileSync(
      file,
      JSON.stringify({ schemaVersion: 1, runs: [{ endedAt: '2026-12-15T00:00:00Z' }] })
    )
    expect(await busyOf('mirror-runs')).toBe(false)
    writeFileSync(file, JSON.stringify({ schemaVersion: 1, runs: [{ endedAt: null }] }))
    expect(await busyOf('mirror-runs')).toBe(true)
  })

  it('SLURM links: a linked job has not been seen to end', async () => {
    expect(await busyOf('slurm-links')).toBe(false)
    slurmLinks = [{ closedAt: '2026-12-15T00:00:00Z' }]
    expect(await busyOf('slurm-links')).toBe(false)
    slurmLinks = [{ closedAt: '2026-12-15T00:00:00Z' }, { closedAt: null }]
    expect(await busyOf('slurm-links')).toBe(true)
  })

  it('held jobs: the host has jobs it is to release', async () => {
    expect(await busyOf('held-jobs')).toBe(false)
    heldBusy = true
    expect(await busyOf('held-jobs')).toBe(true)
  })
})

describe('with the idle monitor', () => {
  function idlePorts(keepAlive: OrcadManagedIdleExitPorts['keepAlive']): OrcadManagedIdleExitPorts {
    return {
      readClientActivity: () => ({ openConnections: 0, requestsInFlight: 0, lastRequestAt: 0 }),
      listTerminals: async () => [],
      countDaemonSessions: async () => 0,
      hasDaemon: () => false,
      agentStates: () => [],
      hasChatProviders: () => false,
      hasStagedMigration: () => false,
      automationsBusy: () => false,
      activationFenceExists: async () => false,
      keepAlive
    }
  }

  it('adds the keep-alive probes after the existing ones, and none without the port', () => {
    const config = { timeoutMs: 1_000, activationRoot: '/f' }
    const without = createOrcadIdleProbes(config, idlePorts(undefined)).map((probe) => probe.name)
    const governor = createOrcadKeepAliveGovernor({
      reasons: () => [],
      lastClientActivityAt: () => 0
    })
    const withPort = createOrcadIdleProbes(config, idlePorts(governor.probes)).map(
      (probe) => probe.name
    )
    expect(withPort.slice(0, without.length)).toEqual(without)
    expect(withPort.slice(without.length)).toHaveLength(7)
  })

  it('a server with only the relay on stays up past the quiet period, and idles out once the relay is off', async () => {
    let relayOn = true
    let now = 10_000
    const governor = createOrcadKeepAliveGovernor({
      reasons: () => [reason('phone-access', () => relayOn)],
      lastClientActivityAt: () => 0,
      now: () => now,
      log: () => undefined
    })
    const stops: number[] = []
    const monitor = new OrcadIdleExitMonitor({
      timeoutMs: 15 * 60_000,
      probes: createOrcadIdleProbes(
        { timeoutMs: 15 * 60_000, activationRoot: '/f' },
        idlePorts(governor.probes)
      ),
      lastClientActivityAt: () => 0,
      onIdle: () => {
        stops.push(now)
      },
      now: () => now,
      log: () => undefined
    })

    // An hour with only the relay on: never stops.
    for (let minute = 0; minute < 60; minute += 1) {
      now += 60_000
      expect(await monitor.check()).toBe(false)
    }
    expect(stops).toEqual([])

    // The relay goes off: the quiet period starts and, 15 minutes on, the server stops as before.
    relayOn = false
    now += 60_000
    expect(await monitor.check()).toBe(false)
    now += 15 * 60_000
    expect(await monitor.check()).toBe(true)
    expect(stops).toHaveLength(1)
  })

  it('a stuck reason lets the server stop once its cap runs out', async () => {
    let now = 10_000
    const governor = createOrcadKeepAliveGovernor({
      reasons: () => [reason('workers', () => true)],
      lastClientActivityAt: () => 0,
      now: () => now,
      log: () => undefined
    })
    const stops: number[] = []
    const monitor = new OrcadIdleExitMonitor({
      timeoutMs: 60_000,
      probes: createOrcadIdleProbes(
        { timeoutMs: 60_000, activationRoot: '/f' },
        idlePorts(governor.probes)
      ),
      lastClientActivityAt: () => 0,
      onIdle: () => {
        stops.push(now)
      },
      now: () => now,
      log: () => undefined
    })
    expect(await monitor.check()).toBe(false)
    now += ORCAD_KEEP_ALIVE_CAPS_MS.workers - 1
    expect(await monitor.check()).toBe(false)
    now += 1
    expect(await monitor.check()).toBe(false)
    now += 60_000
    expect(await monitor.check()).toBe(true)
    expect(stops).toHaveLength(1)
  })
})
