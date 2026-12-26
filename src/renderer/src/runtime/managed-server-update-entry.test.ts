import { describe, expect, it } from 'vitest'
import type { ServerAutoUpdateHostStatus } from '../../../shared/server-auto-update'
import type { RemoteServerUpdateEntry } from './remote-server-update-coordinator'
import {
  reconcileManagedServerUpdateEntries,
  reconcileManagedServerUpdateEntry
} from './managed-server-update-entry'

function entry(phase: RemoteServerUpdateEntry['phase']): RemoteServerUpdateEntry {
  return {
    environmentId: 'env-1',
    name: 'Build box',
    phase,
    currentVersion: '1.4.8',
    targetVersion: '1.4.9',
    progress: null,
    runtimeId: 'runtime-1',
    liveTabCount: 0,
    liveLeafCount: 0,
    support: null,
    error: null
  }
}

function look(updateAvailable: boolean | undefined): ServerAutoUpdateHostStatus {
  return {
    environmentId: 'env-1',
    sshTargetId: 'ssh-1',
    hostLabel: 'Build box',
    mode: 'idle',
    modeSource: 'global',
    activeVersion: '0.1.0+aa',
    bundledVersion: '0.1.0+bb',
    phase: 'up-to-date',
    ...(updateAvailable === undefined ? {} : { updateAvailable })
  }
}

describe("a managed server's paired-server update check", () => {
  it('reads as current when the desktop found nothing to update', () => {
    expect(reconcileManagedServerUpdateEntry(entry('manual'), look(false))).toMatchObject({
      phase: 'current',
      targetVersion: '1.4.8'
    })
    expect(reconcileManagedServerUpdateEntry(entry('available'), look(false)).phase).toBe('current')
  })

  it('keeps its own answer when an update is due, unknown, or in flight', () => {
    expect(reconcileManagedServerUpdateEntry(entry('manual'), look(true)).phase).toBe('manual')
    expect(reconcileManagedServerUpdateEntry(entry('manual'), look(undefined)).phase).toBe('manual')
    expect(reconcileManagedServerUpdateEntry(entry('manual'), undefined).phase).toBe('manual')
    expect(reconcileManagedServerUpdateEntry(entry('restarting'), look(false)).phase).toBe(
      'restarting'
    )
  })

  it('returns the same map when nothing changes, so nothing repaints', () => {
    const current = new Map([['env-1', entry('current')]])
    expect(reconcileManagedServerUpdateEntries(current, { 'env-1': look(false) })).toBe(current)
    const manual = new Map([['env-1', entry('manual')]])
    const next = reconcileManagedServerUpdateEntries(manual, { 'env-1': look(false) })
    expect(next).not.toBe(manual)
    expect(next.get('env-1')?.phase).toBe('current')
  })
})
