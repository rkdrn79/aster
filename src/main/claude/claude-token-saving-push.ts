import {
  normalizeClaudeTokenSaving,
  type ClaudeTokenSavingSettings
} from '../../shared/claude-token-saving'
import type { GlobalSettings } from '../../shared/global-settings-types'
import { resolveEnvironment } from '../../shared/runtime-environment-store'
import { callRuntimeEnvironment } from '../ipc/runtime-environments/runtime-environment-transport-routing'
import { getCanonicalUserDataPath } from '../persistence/loading-store/user-data-path'
import {
  getSshConnectionManager,
  listRegisteredSshTargets
} from '../ssh/targets/ssh-target-registry'

const PUSH_TIMEOUT_MS = 15_000
/** orcad may still be starting when the host connects; a later try usually lands. */
const RETRY_DELAYS_MS = [5_000, 30_000, 120_000] as const

export type ClaudeTokenSavingPushOutcome = 'pushed' | 'older-server' | 'no-server'

export type ClaudeTokenSavingPushTransport = {
  call: (targetId: string, settings: ClaudeTokenSavingSettings) => Promise<'ok' | 'older-server'>
}

/** An orcad from before Token saving refuses the unknown settings key; its Claude launches keep
 *  Claude's own defaults until it is updated. */
export function isOlderServerTokenSavingRefusal(error: { code: string; message: string }): boolean {
  return error.code === 'method_not_found' || error.message.includes('claudeTokenSaving')
}

const orcadTransport: ClaudeTokenSavingPushTransport = {
  async call(targetId, settings) {
    const target = listRegisteredSshTargets().find((entry) => entry.id === targetId)
    const environmentId = target?.orcadFence?.environmentId
    if (!environmentId) {
      throw new Error('No Aster server runs on this host.')
    }
    const userDataPath = getCanonicalUserDataPath()
    const environment = resolveEnvironment(userDataPath, environmentId)
    if (!environment.runtimeId) {
      throw new Error('The Aster server on this host is not verified yet.')
    }
    const response = await callRuntimeEnvironment(
      userDataPath,
      environment.id,
      'settings.update',
      { claudeTokenSaving: settings },
      PUSH_TIMEOUT_MS,
      environment.pairingRevision,
      undefined,
      { expectedEnvironmentRuntimeId: environment.runtimeId }
    )
    if (response.ok) {
      return 'ok'
    }
    if (isOlderServerTokenSavingRefusal(response.error)) {
      return 'older-server'
    }
    throw new Error(response.error.message)
  }
}

/**
 * Gives one SSH host's orcad this desktop's Token saving settings, so the Claude agents it
 * launches (chats and terminals) carry the same env as local ones.
 */
export async function pushClaudeTokenSavingOnce(
  targetId: string,
  settings: Pick<GlobalSettings, 'claudeTokenSaving'>,
  transport: ClaudeTokenSavingPushTransport = orcadTransport
): Promise<ClaudeTokenSavingPushOutcome> {
  const target = listRegisteredSshTargets().find((entry) => entry.id === targetId)
  if (!target?.orcadFence?.environmentId) {
    return 'no-server'
  }
  const answer = await transport.call(
    targetId,
    normalizeClaudeTokenSaving(settings.claudeTokenSaving)
  )
  return answer === 'ok' ? 'pushed' : 'older-server'
}

type SettingsSource = { getSettings(): Pick<GlobalSettings, 'claudeTokenSaving'> }

let settingsSource: SettingsSource | null = null
let unsubscribeSettings: (() => void) | null = null
const generations = new Map<string, number>()
const olderServersNoted = new Set<string>()

/** Pushes now, retrying a few times; a newer push supersedes a pending retry. */
export function pushClaudeTokenSavingToHost(targetId: string): void {
  const source = settingsSource
  if (!source) {
    return
  }
  const generation = (generations.get(targetId) ?? 0) + 1
  generations.set(targetId, generation)
  const attempt = (index: number): void => {
    // Why inside the chain: a connect must never fail on this push.
    Promise.resolve()
      .then(() => pushClaudeTokenSavingOnce(targetId, source.getSettings()))
      .then((outcome) => {
        if (outcome === 'older-server' && !olderServersNoted.has(targetId)) {
          olderServersNoted.add(targetId)
          console.info(
            `[token-saving] The Aster server on ${targetId} predates Token saving; update it to apply the settings there.`
          )
        }
      })
      .catch((error: unknown) => {
        const delay = RETRY_DELAYS_MS[index]
        if (delay === undefined || generations.get(targetId) !== generation) {
          console.warn(`[token-saving] Could not send Token saving settings to ${targetId}:`, error)
          return
        }
        setTimeout(() => {
          if (generations.get(targetId) === generation) {
            attempt(index + 1)
          }
        }, delay).unref?.()
      })
  }
  attempt(0)
}

/** Reads settings from `store` and re-pushes to every connected host when they change. The
 *  desktop calls it again on window re-registration; only the newest store stays subscribed. */
export function installClaudeTokenSavingPush(store: {
  getSettings(): Pick<GlobalSettings, 'claudeTokenSaving'>
  onSettingsChanged?: (listener: (updates: Partial<GlobalSettings>) => void) => () => void
}): void {
  unsubscribeSettings?.()
  // Why the check: SSH handler tests register with partial stores that hold no settings.
  settingsSource = typeof store.getSettings === 'function' ? store : null
  unsubscribeSettings =
    store.onSettingsChanged?.((updates) => {
      if (!('claudeTokenSaving' in updates)) {
        return
      }
      for (const target of listRegisteredSshTargets()) {
        if (
          target.orcadFence?.environmentId &&
          getSshConnectionManager()?.getConnection(target.id)?.getState().status === 'connected'
        ) {
          pushClaudeTokenSavingToHost(target.id)
        }
      }
    }) ?? null
}
