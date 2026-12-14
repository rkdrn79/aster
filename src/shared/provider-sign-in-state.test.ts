import { describe, expect, it } from 'vitest'
import { claudeSignInState, codexSignInState } from './provider-sign-in-state'
import type {
  ClaudeManagedAccountSummary,
  ClaudeRateLimitAccountsState,
  CodexManagedAccountSummary,
  CodexRateLimitAccountsState
} from './managed-account-types'
import type { ProviderRateLimits, UsageRateLimitFailureKind } from './rate-limit-types'

function limits(
  provider: 'claude' | 'codex',
  status: ProviderRateLimits['status'],
  extra: Partial<ProviderRateLimits> & { failureKind?: UsageRateLimitFailureKind } = {}
): ProviderRateLimits {
  const { failureKind, ...rest } = extra
  return {
    provider,
    session: null,
    weekly: null,
    updatedAt: 1,
    error: null,
    status,
    ...(failureKind ? { usageMetadata: { failureKind } } : {}),
    ...rest
  }
}

function claudeAccount(
  id: string,
  flags: Partial<ClaudeManagedAccountSummary> = {}
): ClaudeManagedAccountSummary {
  return {
    id,
    email: `${id}@example.com`,
    authMethod: 'subscription-oauth',
    createdAt: 1,
    updatedAt: 1,
    lastAuthenticatedAt: 1,
    ...flags
  }
}

function claudeAccounts(
  activeAccountId: string | null,
  accounts: ClaudeManagedAccountSummary[],
  extra: Partial<ClaudeRateLimitAccountsState> = {}
): ClaudeRateLimitAccountsState {
  return { accounts, activeAccountId, ...extra }
}

function codexAccount(id: string): CodexManagedAccountSummary {
  return { id, email: `${id}@example.com`, createdAt: 1, updatedAt: 1, lastAuthenticatedAt: 1 }
}

function codexAccounts(
  activeAccountId: string | null,
  accounts: CodexManagedAccountSummary[],
  authKind?: 'oauth' | 'api-key' | 'none'
): CodexRateLimitAccountsState {
  return {
    accounts,
    activeAccountId,
    ...(authKind
      ? {
          systemDefault: {
            hasAuth: authKind !== 'none',
            authKind,
            email: null,
            providerAccountId: null,
            workspaceLabel: null
          }
        }
      : {})
  }
}

describe('claudeSignInState', () => {
  it('is signed in when usage was read', () => {
    expect(claudeSignInState({ limits: limits('claude', 'ok') })).toBe('signed-in')
  })

  it('is signed in on a saved account or the system default login', () => {
    expect(claudeSignInState({ accounts: claudeAccounts('a', [claudeAccount('a')]) })).toBe(
      'signed-in'
    )
    expect(
      claudeSignInState({ accounts: claudeAccounts(null, [], { systemDefaultEmail: 'me@x.com' }) })
    ).toBe('signed-in')
  })

  it('is signed out when the active account needs a sign-in', () => {
    expect(
      claudeSignInState({
        accounts: claudeAccounts('a', [claudeAccount('a', { needsSignIn: true })])
      })
    ).toBe('signed-out')
  })

  it('counts an account that runs on the system default as signed in', () => {
    expect(
      claudeSignInState({
        accounts: claudeAccounts('a', [
          claudeAccount('a', { needsSignIn: true, runsOnSystemDefault: true })
        ])
      })
    ).toBe('signed-in')
  })

  it('is signed out when the usage reading errors for missing credentials', () => {
    expect(
      claudeSignInState({
        limits: limits('claude', 'error', { failureKind: 'missing-credentials' })
      })
    ).toBe('signed-out')
  })

  it('does not call an API-key user signed out', () => {
    // The host answers "unavailable, missing credentials" for API-key billing and for no login alike.
    expect(
      claudeSignInState({
        limits: limits('claude', 'unavailable', { failureKind: 'missing-credentials' })
      })
    ).toBe('unknown')
  })

  it('is unknown with nothing read', () => {
    expect(claudeSignInState({})).toBe('unknown')
    expect(claudeSignInState({ accounts: claudeAccounts(null, []) })).toBe('unknown')
  })
})

describe('codexSignInState', () => {
  it('reads the system default home', () => {
    expect(codexSignInState({ accounts: codexAccounts(null, [], 'oauth') })).toBe('signed-in')
    expect(codexSignInState({ accounts: codexAccounts(null, [], 'api-key') })).toBe('signed-in')
    expect(codexSignInState({ accounts: codexAccounts(null, [], 'none') })).toBe('signed-out')
  })

  it('is signed out when the active home has a stale login', () => {
    expect(
      codexSignInState({
        accounts: codexAccounts('a', [codexAccount('a')]),
        limits: limits('codex', 'error', { error: 'Your access token could not be refreshed.' })
      })
    ).toBe('signed-out')
    expect(
      codexSignInState({
        accounts: codexAccounts(null, [], 'oauth'),
        limits: limits('codex', 'error', { error: 'Please sign in again.' })
      })
    ).toBe('signed-out')
  })

  it('does not read an API-key home as signed out from its ChatGPT-auth usage error', () => {
    expect(
      codexSignInState({
        accounts: codexAccounts(null, [], 'api-key'),
        limits: limits('codex', 'error', { error: 'ChatGPT authentication required' })
      })
    ).toBe('signed-in')
  })

  it('is signed in on a saved account, and unknown for an account the list lacks', () => {
    expect(codexSignInState({ accounts: codexAccounts('a', [codexAccount('a')]) })).toBe(
      'signed-in'
    )
    expect(codexSignInState({ accounts: codexAccounts('gone', [codexAccount('a')]) })).toBe(
      'unknown'
    )
    expect(codexSignInState({ limits: limits('codex', 'ok') })).toBe('signed-in')
    expect(codexSignInState({})).toBe('unknown')
  })
})
