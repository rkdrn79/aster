import { useEffect, useState } from 'react'
import { listPairedHosts, switchActivePairedHost } from '@/web/web-paired-hosts'
import { readStoredWebRuntimeEnvironment } from '@/web/web-runtime-environment'
import { openPhoneInboxTarget } from './inbox/phone-inbox-open'
import { openPhoneSessionFromNotice, showPhoneTab } from './phone-attention-open'
import { usePhoneNavigation } from './phone-navigation-store'
import {
  parsePhoneNotifyLaunch,
  parsePhoneNotifyMessage,
  routePhoneNotifyTap,
  type PhoneNotifyTap
} from './phone-notify-open-target'
import { hostIdForPushScope, readPushScopeMap } from './phone-notify-scopes'
import type { PhoneSession } from './phone-sessions'
import { phoneWorkspaceLabel, usePhoneProjects } from './use-phone-projects'

const NOTIFY_QUERY_KEYS = ['notify', 'pushScope']
// Where a tap from another server waits while the page reloads onto that server.
const AFTER_SWITCH_KEY = 'orca.web.notifyAfterSwitch.v1'
// Why this long: a cold start from a tap pairs and connects through the relay first.
const SESSION_WAIT_MS = 30_000

function readAfterSwitch(): PhoneNotifyTap | null {
  try {
    const raw = window.sessionStorage.getItem(AFTER_SWITCH_KEY)
    return raw ? parsePhoneNotifyMessage({ type: 'aster-notify-open', ...JSON.parse(raw) }) : null
  } catch {
    return null
  }
}

// Why cached and cleared in an effect: a render React throws away (a suspended lazy child) must
// not consume the target, so the read is pure and repeatable until the shell commits.
let launchTap: PhoneNotifyTap | null | undefined

/** The tap the app was opened with (`?notify=` and `?pushScope=`), or one waiting out a server switch. */
function readLaunchTap(): PhoneNotifyTap | null {
  launchTap ??= parsePhoneNotifyLaunch(window.location.search) ?? readAfterSwitch()
  return launchTap
}

function clearLaunchTap(): void {
  launchTap = null
  window.sessionStorage.removeItem(AFTER_SWITCH_KEY)
  const url = new URL(window.location.href)
  if (NOTIFY_QUERY_KEYS.some((key) => url.searchParams.has(key))) {
    NOTIFY_QUERY_KEYS.forEach((key) => url.searchParams.delete(key))
    window.history.replaceState(window.history.state, '', url.href)
  }
}

/** Reloads onto another paired server and opens the tap there, as the tap came from it. */
function switchServerFor(tap: PhoneNotifyTap, hostId: string): boolean {
  window.sessionStorage.setItem(
    AFTER_SWITCH_KEY,
    JSON.stringify({ target: tap.target, scope: tap.scope })
  )
  return switchActivePairedHost(hostId, () => window.location.reload())
}

/**
 * Opens what a tapped notification names: from the service worker's message while the app runs,
 * or from the launch URL after a cold start. An inbox target opens its item's decision sheet on
 * whichever server sent it; a Run or session of another server switches to that server first. A
 * session waits until the host lists it.
 */
export function usePhoneNotifyOpen(sessions: readonly PhoneSession[]): void {
  const [pending, setPending] = useState<PhoneNotifyTap | null>(readLaunchTap)
  const { byWorkspaceId } = usePhoneProjects()

  useEffect(() => {
    clearLaunchTap()
    if (!('serviceWorker' in navigator)) {
      return
    }
    const onMessage = (event: MessageEvent<unknown>): void => {
      const tap = parsePhoneNotifyMessage(event.data)
      if (tap) {
        setPending(tap)
      }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    if (!pending) {
      return
    }
    const pairedIds = new Set(listPairedHosts().map((host) => host.id))
    const named = hostIdForPushScope(
      pending.scope,
      readPushScopeMap(window.localStorage),
      document.baseURI
    )
    const route = routePhoneNotifyTap(
      pending,
      named && pairedIds.has(named) ? named : null,
      readStoredWebRuntimeEnvironment()?.id ?? null
    )
    if (route.kind === 'inbox') {
      openPhoneInboxTarget({
        hostId: route.hostId,
        itemId: route.item,
        worktreeId: route.worktreeId,
        kind: null
      })
      setPending(null)
      return
    }
    if (route.kind === 'switch-server') {
      const switched = switchServerFor(pending, route.hostId)
      if (switched) {
        return
      }
      // Why fall back: a server this phone no longer has leaves the tap to the active one.
      setPending({ ...pending, scope: null })
      return
    }
    if (route.kind === 'run') {
      const { target } = route
      showPhoneTab('runs')
      usePhoneNavigation.getState().push({
        kind: 'run',
        worktreeId: target.worktreeId,
        experiment: target.experiment,
        run: target.run,
        title: target.title || target.run
      })
      setPending(null)
      return
    }
    const { target } = route
    // Sessions are sorted most urgent first, so this is the one that asked.
    const session = sessions.find(
      (entry) => entry.worktreeId === target.worktreeId && entry.running
    )
    if (session) {
      openPhoneSessionFromNotice(
        session,
        phoneWorkspaceLabel(byWorkspaceId.get(session.worktreeId))
      )
      setPending(null)
      return
    }
    const timer = window.setTimeout(() => {
      showPhoneTab('agents')
      setPending(null)
    }, SESSION_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [pending, sessions, byWorkspaceId])
}
