import { describe, expect, it } from 'vitest'
import { managedServerUpdateStateLabel } from './managed-server-update-state-copy'

describe("a managed server's update line in its details", () => {
  it('says same code keeps running, and names an available update', () => {
    expect(managedServerUpdateStateLabel({ state: 'same-code', bundledVersion: '0.1.0+bb' })).toBe(
      'Same server code as this app, so it keeps running without an update.'
    )
    expect(managedServerUpdateStateLabel({ state: 'available', bundledVersion: '0.1.0+bb' })).toBe(
      'Update available: 0.1.0+bb'
    )
  })

  it('adds nothing for a current or held server, or a status from an older desktop', () => {
    expect(managedServerUpdateStateLabel({ state: 'current', bundledVersion: null })).toBeNull()
    expect(managedServerUpdateStateLabel({ state: 'held', bundledVersion: null })).toBeNull()
    expect(managedServerUpdateStateLabel(undefined)).toBeNull()
  })
})
