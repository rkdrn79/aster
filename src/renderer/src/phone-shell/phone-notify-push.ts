import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import type {
  PhoneNotifySubscribeResult,
  PhoneNotifyVapidKeyResult
} from '../../../shared/phone-notify-contract'
import { base64urlBytes, sameKey } from './phone-notify-keys'
import { resolvePushScope } from './phone-notify-scopes'

const LOCAL_HOST = { kind: 'local' } as const

/** Where Web Push can run here: `unsupported` hides the switch, `home-screen` explains iOS's rule. */
export type PhoneNotifySupport = 'supported' | 'home-screen' | 'unsupported'

function isAppleTouchDevice(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
  )
}

function isStandaloneApp(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Reflect.get(navigator, 'standalone') === true
  )
}

export function readPhoneNotifySupport(): PhoneNotifySupport {
  if (
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  ) {
    return 'supported'
  }
  // Why: iOS exposes Web Push only to a web app opened from the Home Screen, never to a tab.
  return isAppleTouchDevice() && !isStandaloneApp() ? 'home-screen' : 'unsupported'
}

/** The host's VAPID key, or null when the host predates phone notifications or cannot send them. */
export async function readHostVapidKey(): Promise<string | null> {
  try {
    const result = await callRuntimeRpc<PhoneNotifyVapidKeyResult>(
      LOCAL_HOST,
      'phoneNotify.vapidKey'
    )
    return result.available ? result.publicKey : null
  } catch {
    // Why every error: an older host answers method_not_found, and either way there is no switch.
    return null
  }
}

/** Waits, up to a limit, for a freshly registered worker to take over; subscribing needs it active. */
export async function waitForActiveWorker(
  registration: Pick<ServiceWorkerRegistration, 'active' | 'installing' | 'waiting'>,
  timeoutMs = 10_000
): Promise<void> {
  const worker = registration.active ? null : (registration.installing ?? registration.waiting)
  if (!worker) {
    return
  }
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, timeoutMs)
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') {
        window.clearTimeout(timer)
        resolve()
      }
    })
  })
}

/**
 * The worker registration that holds this server's push subscription. Each server has its own
 * scope (phone-notify-scopes.ts), so subscribing for one never replaces another's.
 */
export async function registerPhoneNotifyWorker(
  hostId: string,
  publicKey: string
): Promise<ServiceWorkerRegistration> {
  // Why relative: the hosted client lives under a folder (e.g. /app/), which holds the worker.
  const scope = await resolvePushScope({
    hostId,
    publicKey,
    registrations: await navigator.serviceWorker.getRegistrations(),
    base: document.baseURI,
    storage: window.localStorage
  })
  const registration = await navigator.serviceWorker.register('./sw.js', { scope })
  await waitForActiveWorker(registration)
  return registration
}

/** This browser's subscription for `publicKey`; one made for another host key is dropped. */
export async function readCurrentSubscription(
  registration: ServiceWorkerRegistration,
  publicKey: string
): Promise<PushSubscription | null> {
  const existing = await registration.pushManager.getSubscription()
  if (!existing || sameKey(existing.options.applicationServerKey, publicKey)) {
    return existing
  }
  await existing.unsubscribe().catch(() => false)
  return null
}

/** Must run inside the tap: iOS shows the permission prompt only for a user gesture. */
export function subscribeInGesture(
  registration: ServiceWorkerRegistration,
  publicKey: string
): Promise<PushSubscription> {
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: base64urlBytes(publicKey)
  })
}

export async function sendSubscriptionToHost(
  subscription: PushSubscription,
  publicKey: string
): Promise<PhoneNotifySubscribeResult> {
  const { endpoint, keys } = subscription.toJSON()
  if (!endpoint || !keys?.p256dh || !keys.auth) {
    return { subscribed: false, reason: 'invalid_keys' }
  }
  return callRuntimeRpc<PhoneNotifySubscribeResult>(LOCAL_HOST, 'phoneNotify.subscribe', {
    endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
    applicationServerKey: publicKey,
    subject: window.location.origin
  })
}

export async function removeSubscription(registration: ServiceWorkerRegistration): Promise<void> {
  await callRuntimeRpc(LOCAL_HOST, 'phoneNotify.unsubscribe').catch(() => undefined)
  const existing = await registration.pushManager.getSubscription()
  await existing?.unsubscribe()
}
