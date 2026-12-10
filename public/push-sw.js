// Se carga dentro del service worker de la app (vite.config.ts > workbox.importScripts).
self.addEventListener('push', (event) => {
  let d = {}
  try {
    d = event.data ? event.data.json() : {}
  } catch {
    d = { titulo: 'Kardex', cuerpo: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(d.titulo || 'Kardex', {
      body: d.cuerpo || '',
      icon: '/icon-192.png',
      tag: d.tag || undefined,
      renotify: Boolean(d.tag),
      vibrate: [200, 100, 200],
      data: { url: d.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      for (const v of ventanas) {
        if (v.url.startsWith(self.location.origin) && 'focus' in v) {
          return v.focus().then((f) => (f && 'navigate' in f ? f.navigate(url) : f))
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
