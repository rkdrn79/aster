// Whether a provider's agent can start here: what the account lists and the usage reading say
// about the sign-in on one host. Only a clear "signed out" is a no; anything unreadable is unknown.

import { isCodexAuthError } from './codex-auth-errors'
import type {
  ClaudeRateLimitAccountsState,
  CodexRateLimitAccountsState
} from './managed-account-types'
import type { ProviderRateLimits } from './rate-limit-types'

export type ProviderSignInState = 'signed-in' | 'signed-out' | 'unknown'

export type ProviderSignInInput<Accounts> = {
  accounts?: Accounts | null
  /** The host's usage reading for the provider; null before the first one lands. */
  limits?: ProviderRateLimits | null
}

/**
 * Claude. An API-key user has no subscription login and the usage reading says "unavailable",
 * exactly like no login at all, so that reading alone stays unknown. A saved account that says
 * "sign in again", or a reading that errors for missing credentials, is signed out.
 */
export function claudeSignInState(
  input: ProviderSignInInput<ClaudeRateLimitAccountsState>
): ProviderSignInState {
  const { accounts, limits } = input
  const active = accounts?.accounts.find((account) => account.id === accounts.activeAccountId)
  if (limits?.status === 'ok') {
    return 'signed-in'
  }
  if (active?.runsOnSystemDefault) {
    return 'signed-in'
  }
  if (active?.needsSignIn) {
    return 'signed-out'
  }
  if (limits?.status === 'error' && limits.usageMetadata?.failureKind === 'missing-credentials') {
    return 'signed-out'
  }
  if (active || accounts?.systemDefaultEmail) {
    return 'signed-in'
  }
  return 'unknown'
}

/** Codex. The system-default home says outright whether it holds a ChatGPT or API-key login. */
export function codexSignInState(
  input: ProviderSignInInput<CodexRateLimitAccountsState>
): ProviderSignInState {
  const { accounts, limits } = input
  const refused = limits?.status === 'error' && isCodexAuthError(limits.error)
  if (accounts?.activeAccountId) {
    if (refused) {
      return 'signed-out'
    }
    return accounts.accounts.some((account) => account.id === accounts.activeAccountId)
      ? 'signed-in'
      : 'unknown'
  }
  const authKind = accounts?.systemDefault?.authKind
  if (authKind === 'none') {
    return 'signed-out'
  }
  // Why before the usage reading: a home with only an API key answers usage with a ChatGPT-auth error.
  if (authKind === 'api-key') {
    return 'signed-in'
  }
  if (refused) {
    return 'signed-out'
  }
  return authKind === 'oauth' || limits?.status === 'ok' ? 'signed-in' : 'unknown'
}
