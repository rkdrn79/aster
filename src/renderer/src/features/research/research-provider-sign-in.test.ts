import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProviderAccountsSnapshot } from '@/runtime/runtime-provider-accounts-client'
import { createEmptyRateLimitState } from '../../../../shared/rate-limit-state-factory'
import type { ProviderRateLimits, RateLimitState } from '../../../../shared/rate-limit-types'

const storeState = vi.hoisted(() => {
  const rateLimits: { current: unknown } = { current: null }
  return { rateLimits }
})
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      detectedAgentIds: ['claude', 'codex'],
      settings: { disabledTuiAgents: [] },
      rateLimits: storeState.rateLimits.current
    })
  }
}))

const fetchSnapshot = vi.hoisted(() => vi.fn())
vi.mock('@/runtime/runtime-provider-accounts-client', () => ({
  fetchProviderAccountsSnapshot: fetchSnapshot
}))
vi.mock('@/runtime/structured-agent-session-owner', () => ({
  structuredAgentSessionTargetForHost: (hostId: string | null | undefined) =>
    hostId === 'local'
      ? { kind: 'local' }
      : hostId?.startsWith('runtime:')
        ? { kind: 'environment', environmentId: hostId.slice('runtime:'.length) }
        : null
}))
vi.mock('@/runtime/runtime-rpc-client', () => ({ callRuntimeRpc: vi.fn() }))
vi.mock('@/lib/worktree-runtime-owner', () => ({ getExecutionHostIdForWorktree: vi.fn() }))
vi.mock('@/store/workspace-record-selectors', () => ({ selectWorktreesByRepo: vi.fn() }))
vi.mock('@/store/slices/worktree-helpers', () => ({ findWorktreeById: vi.fn() }))
vi.mock('./research-project-files', () => ({ readProjectText: vi.fn() }))

import { readWorkerProviderSignIns } from './research-provider-sign-in'
import { reviewerProviderForHost } from './research-model-route'

function limits(
  provider: 'claude' | 'codex',
  status: ProviderRateLimits['status'],
  extra: Partial<ProviderRateLimits> = {}
): ProviderRateLimits {
  return { provider, session: null, weekly: null, updatedAt: 1, error: null, status, ...extra }
}

const claudeSignedOut = limits('claude', 'error', {
  error: 'Sign in again to use this account.',
  usageMetadata: { failureKind: 'missing-credentials' }
})

function snapshot(overrides: Partial<ProviderAccountsSnapshot>): ProviderAccountsSnapshot {
  return {
    claude: { accounts: [], activeAccountId: null },
    codex: { accounts: [], activeAccountId: null },
    rateLimits: null,
    ...overrides
  }
}

function codexSystemDefault(authKind: 'oauth' | 'api-key' | 'none') {
  return {
    accounts: [],
    activeAccountId: null,
    systemDefault: {
      hasAuth: authKind !== 'none',
      authKind,
      email: null,
      providerAccountId: null,
      workspaceLabel: null
    }
  }
}

function setStoreLimits(next: RateLimitState | null): void {
  storeState.rateLimits.current = next
}

beforeEach(() => {
  fetchSnapshot.mockReset()
  setStoreLimits(null)
})

describe('worker provider sign-in', () => {
  it('reads a local host from its accounts and this app’s usage readings', async () => {
    setStoreLimits(createEmptyRateLimitState({ claude: limits('claude', 'ok') }))
    fetchSnapshot.mockResolvedValue(snapshot({ codex: codexSystemDefault('none') }))
    await expect(readWorkerProviderSignIns('local')).resolves.toEqual({
      claude: 'signed-in',
      codex: 'signed-out'
    })
    expect(fetchSnapshot).toHaveBeenCalledWith({ kind: 'local' })
  })

  it('reads a paired server from the readings its own snapshot carries', async () => {
    // This app's own readings say Claude is fine; the server's say it is signed out.
    setStoreLimits(
      createEmptyRateLimitState({ claude: limits('claude', 'ok'), codex: limits('codex', 'ok') })
    )
    fetchSnapshot.mockResolvedValue(
      snapshot({ rateLimits: createEmptyRateLimitState({ claude: claudeSignedOut }) })
    )
    await expect(readWorkerProviderSignIns('runtime:gpu')).resolves.toEqual({
      claude: 'signed-out',
      codex: 'unknown'
    })
    expect(fetchSnapshot).toHaveBeenCalledWith({ kind: 'environment', environmentId: 'gpu' })
  })

  it('is unknown for a host nothing serves, and when the read fails or stalls', async () => {
    const unknown = { claude: 'unknown', codex: 'unknown' }
    await expect(readWorkerProviderSignIns('ssh:t1')).resolves.toEqual(unknown)
    fetchSnapshot.mockRejectedValue(new Error('offline'))
    await expect(readWorkerProviderSignIns('local')).resolves.toEqual(unknown)
    vi.useFakeTimers()
    fetchSnapshot.mockReturnValue(new Promise(() => {}))
    const pending = readWorkerProviderSignIns('local')
    await vi.advanceTimersByTimeAsync(5_000)
    await expect(pending).resolves.toEqual(unknown)
    vi.useRealTimers()
  })
})

describe('cross-model reviewer provider', () => {
  it('moves a Claude author’s review to Codex when Codex is signed in', async () => {
    fetchSnapshot.mockResolvedValue(snapshot({ codex: codexSystemDefault('oauth') }))
    await expect(reviewerProviderForHost('claude', 'local')).resolves.toEqual({
      provider: 'codex',
      differs: true
    })
  })

  it('keeps the same provider when the other one is signed out', async () => {
    fetchSnapshot.mockResolvedValue(snapshot({ codex: codexSystemDefault('none') }))
    await expect(reviewerProviderForHost('claude', 'local')).resolves.toEqual({
      provider: 'claude',
      differs: false
    })
  })

  it('does not pick a signed-out provider the other way round', async () => {
    fetchSnapshot.mockResolvedValue(snapshot({}))
    setStoreLimits(createEmptyRateLimitState({ claude: claudeSignedOut }))
    await expect(reviewerProviderForHost('codex', 'local')).resolves.toEqual({
      provider: 'codex',
      differs: false
    })
  })

  it('still prefers the other provider when its sign-in cannot be read', async () => {
    fetchSnapshot.mockRejectedValue(new Error('offline'))
    await expect(reviewerProviderForHost('claude', 'local')).resolves.toEqual({
      provider: 'codex',
      differs: true
    })
  })
})
