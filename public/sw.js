// Teach Me Service Worker — Static asset caching & Web Push notifications

const STATIC_CACHE = 'tm-static-v4';
const CORE_ICON_ASSETS = [
  '/images/icons/school.webp',
  '/images/icons/university.webp',
  '/images/icons/digital.webp',
  '/images/icons/technology.webp',
  '/images/icons/languages.webp',
  '/images/icons/personal.webp',
  '/images/icons/schedule.webp',
  '/images/icons/progress.webp',
  '/images/icons/messages.webp',
  '/images/icons/credits.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(CORE_ICON_ASSETS).catch(() => {}))
      .finally(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== STATIC_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (
    url.origin !== self.location.origin ||
    (!url.pathname.startsWith('/images/') && !url.pathname.startsWith('/fonts/'))
  ) {
    return;
  }

  event.respondWith(
    caches.open(STATIC_CACHE).then((cache) =>
      cache.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            cache.put(event.request, response.clone());
          }
          return response;
        });
      })
    )
  );
});

function sanitizeTargetUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '/';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin === self.location.origin) {
      return parsed.pathname + parsed.search + parsed.hash;
    }
  } catch (_) {}
  return '/';
}

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Live class started',
    body: 'A teacher you follow just went live. Tap to join.',
    roomId: '',
    url: '/',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch (_) {
      payload.body = event.data.text() || payload.body;
    }
  }

  const targetUrl = payload.roomId
    ? `/?room=${encodeURIComponent(payload.roomId)}`
    : sanitizeTargetUrl(payload.url);

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.roomId ? `live-${payload.roomId}` : 'teachme-live',
      renotify: true,
      data: { url: targetUrl, roomId: payload.roomId || '' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = sanitizeTargetUrl(event.notification.data && event.notification.data.url);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
