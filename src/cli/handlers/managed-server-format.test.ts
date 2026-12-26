import { describe, expect, it } from 'vitest'
import type { OrcadManagedRuntimeStatus } from '../../shared/orcad-managed-runtime'
import { formatManagedServerStatus } from './managed-server-format'
import { CLI_NAME } from '../../shared/product-brand'

const OLD = '0.1.0+db14881a735c'
const NEW = '0.1.0+5ac1e0ffee00'

function status(update?: OrcadManagedRuntimeStatus['update']): OrcadManagedRuntimeStatus {
  return {
    environmentId: 'env-1',
    sshTargetId: 'ssh-1',
    activeVersion: OLD,
    previousVersion: null,
    activatedAt: null,
    rollbackAvailable: false,
    recovery: null,
    terminals: { liveSessions: 0, startedSinceActivation: 0, daemonProtocolVersion: null },
    migration: null,
    deferredUpdate: null,
    ...(update ? { update } : {})
  }
}

describe('environment status', () => {
  it('says the server is up to date because its code is the same, not that it is behind', () => {
    const text = formatManagedServerStatus(status({ state: 'same-code', bundledVersion: NEW }))
    expect(text).toContain(`Active version: ${OLD}`)
    expect(text).toContain(`Update: up to date (same server code as ${NEW}; no restart needed)`)
  })

  it('names an available update and how to run it', () => {
    expect(
      formatManagedServerStatus(status({ state: 'available', bundledVersion: NEW }))
    ).toContain(`Update: available (${NEW}); run \`${CLI_NAME} environment update\``)
  })

  it('says plainly current, held with its reason, and nothing from an older desktop', () => {
    expect(formatManagedServerStatus(status({ state: 'current', bundledVersion: OLD }))).toContain(
      'Update: up to date'
    )
    expect(
      formatManagedServerStatus(
        status({ state: 'held', bundledVersion: NEW, reason: 'the last update to it failed' })
      )
    ).toContain(`Update: ${NEW} held back: the last update to it failed`)
    expect(formatManagedServerStatus(status())).not.toContain('Update:')
  })
})
