import { beforeEach, describe, expect, it, vi } from 'vitest'

const inspect = vi.hoisted(() => vi.fn())
vi.mock('@/runtime/runtime-terminal-inspection', () => ({ inspectRuntimeTerminalProcess: inspect }))
vi.mock('../../../../shared/remote-runtime-pty-id', () => ({
  isRemoteRuntimePtyId: (id: string) => id.startsWith('remote:')
}))

import { shellIdleState } from './research-terminal-idle'

const hasChildProcesses = vi.fn()
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('window', { api: { pty: { hasChildProcesses } } })
})

describe('shellIdleState', () => {
  it("reads this computer's own process table for a local shell", async () => {
    hasChildProcesses.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    await expect(shellIdleState('pty-1')).resolves.toBe('idle')
    await expect(shellIdleState('pty-1')).resolves.toBe('busy')
    expect(inspect).not.toHaveBeenCalled()
  })

  it('calls a server shell idle only on a live observation with the shell in front', async () => {
    const live = { verdict: 'live', processName: null }
    inspect.mockResolvedValueOnce({
      foregroundProcess: null,
      hasChildProcesses: false,
      foregroundProcessEvidence: live
    })
    await expect(shellIdleState('remote:1')).resolves.toBe('idle')
    expect(inspect).toHaveBeenCalledWith('remote:1')
    inspect.mockResolvedValueOnce({
      foregroundProcess: 'python',
      hasChildProcesses: true,
      foregroundProcessEvidence: live
    })
    await expect(shellIdleState('remote:1')).resolves.toBe('busy')
    inspect.mockResolvedValueOnce({
      hasChildProcesses: true,
      childProcessEvidence: 'no-children',
      foregroundProcessEvidence: live
    })
    await expect(shellIdleState('remote:1')).resolves.toBe('idle')
    inspect.mockResolvedValueOnce({
      hasChildProcesses: false,
      childProcessEvidence: 'children',
      foregroundProcessEvidence: live
    })
    await expect(shellIdleState('remote:1')).resolves.toBe('busy')
  })

  it('does not call a server shell idle when the server cannot say', async () => {
    inspect.mockResolvedValueOnce({ verdict: 'unverifiable', reason: 'old_host' })
    await expect(shellIdleState('remote:1')).resolves.toBe('unknown')
    inspect.mockResolvedValueOnce({
      hasChildProcesses: false,
      foregroundProcessEvidence: { verdict: 'unverifiable', reason: 'process_table_unreadable' }
    })
    await expect(shellIdleState('remote:1')).resolves.toBe('unknown')
    inspect.mockResolvedValueOnce({
      hasChildProcesses: false,
      childProcessEvidence: 'unverifiable',
      foregroundProcessEvidence: { verdict: 'live', processName: null }
    })
    await expect(shellIdleState('remote:1')).resolves.toBe('unknown')
    inspect.mockResolvedValueOnce({ foregroundProcess: 'zsh', hasChildProcesses: false })
    await expect(shellIdleState('remote:1')).resolves.toBe('unknown')
    inspect.mockRejectedValueOnce(new Error('link dropped'))
    await expect(shellIdleState('remote:1')).resolves.toBe('unknown')
  })
})
