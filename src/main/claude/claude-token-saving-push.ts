import {
  normalizeOptionalAsterSkills,
  type AsterOptionalSkill
} from '../../shared/aster-skill-catalog'
import {
  normalizeClaudeTokenSaving,
  type ClaudeTokenSavingSettings
} from '../../shared/claude-token-saving'
import type { GlobalSettings } from '../../shared/global-settings-types'
import { normalizeChainTable, type ModelChainTable } from '../../shared/model-work-categories'
import {
  normalizeResearchWatchWakeMode,
  type ResearchWatchWakeMode
} from '../../shared/research/research-watch-wake-mode'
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

/** Settings a newer orcad accepts beside Token saving; an older one refuses the key by name. */
export const SERVER_SETTING_PUSH_KEYS = [
  'researchWatchWakeMode',
  'researchModelChains',
  'optionalAsterSkills'
] as const
export type ServerSettingPushKey = (typeof SERVER_SETTING_PUSH_KEYS)[number]

export type ClaudeTokenSavingPushOutcome =
  | 'pushed'
  | 'older-server'
  | 'no-server'
  /** Token saving landed; the server predates the keys in `leftOut` and keeps its own for them. */
  | 'pushed-partly'

export type ClaudeTokenSavingPushResult = {
  outcome: ClaudeTokenSavingPushOutcome
  leftOut: ServerSettingPushKey[]
}

/** What one push carries: Token saving, and the settings a server follows once the desktop has set them. */
export type ClaudeTokenSavingPushPayload = {
  claudeTokenSaving: ClaudeTokenSavingSettings
  researchWatchWakeMode?: ResearchWatchWakeMode
  /** "Model by work": the server's `aster research model resolve` reads these chains. */
  researchModelChains?: ModelChainTable
  /** Optional skills switched on; the server's skill installer re-runs when the set changes. */
  optionalAsterSkills?: AsterOptionalSkill[]
}

export type ClaudeTokenSavingPushTransport = {
  call: (
    targetId: string,
    payload: ClaudeTokenSavingPushPayload
  ) => Promise<{ status: 'ok' | 'older-server'; leftOut: ServerSettingPushKey[] }>
}

/** An orcad from before Token saving refuses the unknown settings key; its Claude launches keep
 *  Claude's own defaults until it is updated. */
export function isOlderServerTokenSavingRefusal(error: { code: string; message: string }): boolean {
  return error.code === 'method_not_found' || error.message.includes('claudeTokenSaving')
}

/** An orcad that knows Token saving but not `key` refuses the whole update on that key. */
export function isOlderServerKeyRefusal(
  error: { code: string; message: string },
  key: ServerSettingPushKey
): boolean {
  return error.code === 'invalid_argument' && error.message.includes(key)
}

function withoutKeys(
  payload: ClaudeTokenSavingPushPayload,
  keys: readonly ServerSettingPushKey[]
): ClaudeTokenSavingPushPayload {
  const rest: ClaudeTokenSavingPushPayload = { ...payload }
  for (const key of keys) {
    delete rest[key]
  }
  return rest
}

const orcadTransport: ClaudeTokenSavingPushTransport = {
  async call(targetId, payload) {
    const target = listRegisteredSshTargets().find((entry) => entry.id === targetId)
    const environmentId = target?.orcadFence?.environmentId
    if (!environmentId) {
      throw new Error('No Aster server runs on this host.')
    }
    const userDataPath = getCanonicalUserDataPath()
    const environment = resolveEnvironment(userDataPath, environmentId)
    const runtimeId = environment.runtimeId
    if (!runtimeId) {
      throw new Error('The Aster server on this host is not verified yet.')
    }
    const send = (params: ClaudeTokenSavingPushPayload) =>
      callRuntimeEnvironment(
        userDataPath,
        environment.id,
        'settings.update',
        params,
        PUSH_TIMEOUT_MS,
        environment.pairingRevision,
        undefined,
        { expectedEnvironmentRuntimeId: runtimeId }
      )
    const leftOut: ServerSettingPushKey[] = []
    let params = payload
    // Why a loop: the older server refused the update as a whole, Token saving included, so each
    // retry drops the keys it named until what is left is what it knows.
    for (let attempt = 0; attempt <= SERVER_SETTING_PUSH_KEYS.length; attempt += 1) {
      const response = await send(params)
      if (response.ok) {
        return { status: 'ok', leftOut }
      }
      if (response.error.code === 'method_not_found') {
        return { status: 'older-server', leftOut }
      }
      const refused = SERVER_SETTING_PUSH_KEYS.filter(
        (key) => key in params && isOlderServerKeyRefusal(response.error, key)
      )
      if (refused.length === 0) {
        if (isOlderServerTokenSavingRefusal(response.error)) {
          return { status: 'older-server', leftOut }
        }
        throw new Error(response.error.message)
      }
      leftOut.push(...refused)
      params = withoutKeys(params, refused)
    }
    throw new Error('The Aster server kept refusing the settings update.')
  }
}

type PushedSettings = Pick<
  GlobalSettings,
  'claudeTokenSaving' | 'researchWatchWakeMode' | 'researchModelChains' | 'optionalAsterSkills'
>

/**
 * Gives one SSH host's orcad the settings its agents should follow as this desktop's do: Token
 * saving (the Claude launch env), "When jobs end" (the watch service), "Model by work" chains
 * (`aster research model resolve`) and the optional skills (its skill installer). Each of the
 * last three travels once the desktop has set it; a server that predates one keeps the rest.
 */
export async function pushClaudeTokenSavingOnce(
  targetId: string,
  settings: PushedSettings,
  transport: ClaudeTokenSavingPushTransport = orcadTransport
): Promise<ClaudeTokenSavingPushResult> {
  const target = listRegisteredSshTargets().find((entry) => entry.id === targetId)
  if (!target?.orcadFence?.environmentId) {
    return { outcome: 'no-server', leftOut: [] }
  }
  const answer = await transport.call(targetId, {
    claudeTokenSaving: normalizeClaudeTokenSaving(settings.claudeTokenSaving),
    ...(settings.researchWatchWakeMode === undefined
      ? {}
      : { researchWatchWakeMode: normalizeResearchWatchWakeMode(settings.researchWatchWakeMode) }),
    ...(settings.researchModelChains === undefined
      ? {}
      : { researchModelChains: normalizeChainTable(settings.researchModelChains).categories }),
    ...(settings.optionalAsterSkills === undefined
      ? {}
      : { optionalAsterSkills: normalizeOptionalAsterSkills(settings.optionalAsterSkills) })
  })
  if (answer.status === 'older-server') {
    return { outcome: 'older-server', leftOut: answer.leftOut }
  }
  return {
    outcome: answer.leftOut.length > 0 ? 'pushed-partly' : 'pushed',
    leftOut: answer.leftOut
  }
}

type SettingsSource = { getSettings(): PushedSettings }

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
      .then(({ outcome, leftOut }) => {
        if (outcome === 'older-server' && !olderServersNoted.has(targetId)) {
          olderServersNoted.add(targetId)
          console.info(
            `[token-saving] The Aster server on ${targetId} predates Token saving; update it to apply the settings there.`
          )
        } else if (outcome === 'pushed-partly' && !olderServersNoted.has(targetId)) {
          olderServersNoted.add(targetId)
          console.info(
            `[token-saving] The Aster server on ${targetId} predates ${leftOut.join(', ')}; update it to apply those settings there.`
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
  getSettings(): PushedSettings
  onSettingsChanged?: (listener: (updates: Partial<GlobalSettings>) => void) => () => void
}): void {
  unsubscribeSettings?.()
  // Why the check: SSH handler tests register with partial stores that hold no settings.
  settingsSource = typeof store.getSettings === 'function' ? store : null
  unsubscribeSettings =
    store.onSettingsChanged?.((updates) => {
      if (!['claudeTokenSaving', ...SERVER_SETTING_PUSH_KEYS].some((key) => key in updates)) {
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
