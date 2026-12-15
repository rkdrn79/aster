// Aster's phone notifications. It caches nothing: the app always loads from the network, so a
// stale worker can never pin an old client.
//
// The same script is registered once per paired server, each at its own scope (phone-notify-scopes
// in the app), because one registration holds one push subscription. So `registration.scope`
// says which server a push came from, and the app folder is the one holding this file, whatever
// the scope.

const APP_BASE = new URL('./', self.location.href)

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

function readPayload(event) {
  try {
    const payload = event.data ? event.data.json() : null
    return payload && typeof payload === 'object' ? payload : {}
  } catch {
    return {}
  }
}

// Why always show one: iOS revokes a subscription whose pushes show nothing.
self.addEventListener('push', (event) => {
  const payload = readPayload(event)
  const title = typeof payload.title === 'string' && payload.title ? payload.title : 'Aster'
  const options = {
    body: typeof payload.body === 'string' ? payload.body : '',
    icon: './icon-192.png',
    // The target is the host's (a session, a Run, or a project's inbox); the page parses it.
    data: {
      target: payload.target && typeof payload.target === 'object' ? payload.target : null,
      scope: self.registration.scope
    }
  }
  // Why the id as tag: a repeat of the same news replaces its notification, not stacks.
  if (typeof payload.id === 'string' && payload.id) {
    options.tag = payload.id
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

async function openApp(target, scope) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const open = windows.find((client) => new URL(client.url).pathname.startsWith(APP_BASE.pathname))
  if (open) {
    try {
      await open.focus()
    } catch {
      // Focus can be refused; the message below still moves the app to the target.
    }
    if (target) {
      open.postMessage({ type: 'aster-notify-open', target, scope })
    }
    return
  }
  const url = new URL('./web-index.html', APP_BASE)
  if (target) {
    url.searchParams.set('notify', JSON.stringify(target))
    url.searchParams.set('pushScope', scope)
  }
  await self.clients.openWindow(url.href)
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data
  const target = data ? data.target : null
  const scope = (data && data.scope) || self.registration.scope
  event.waitUntil(openApp(target, scope))
})
