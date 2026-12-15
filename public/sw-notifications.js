// Service worker custom handlers imported into Workbox SW.
// 1. Network-First (ETag revalidated via cache: 'no-cache') for HTML navigations
//    with fast offline fallback so installed PWAs receive new deploys immediately
//    while still booting instantaneously offline at the courts.
// 2. Notification click handler to focus the app and open the relevant team/tab.

const HTML_CACHE_NAME = 'jtt-html-pages-v2';
const NAV_NETWORK_TIMEOUT_MS = 2500;

function getNormalizedShellPath(url) {
  return /\/rsvp(\/|$)/.test(url.pathname) ? './rsvp/' : './';
}

function buildCacheBustedShellUrl(shellKey) {
  const target = new URL(shellKey, self.location.href);
  target.searchParams.set('__swv', String(Date.now()));
  return target.toString();
}

function unwrapRedirectedResponse(response) {
  if (!response || !response.redirected) return response;
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers
  });
}

function fetchFreshHtml(url) {
  return new Promise((resolve, reject) => {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => {
      if (controller) controller.abort();
      reject(new Error('Navigation network timeout'));
    }, NAV_NETWORK_TIMEOUT_MS);

    fetch(
      new Request(url, {
        cache: 'no-store',
        credentials: 'same-origin'
      }),
      controller ? { signal: controller.signal } : undefined
    )
      .then((response) => {
        clearTimeout(timer);
        resolve(response);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(HTML_CACHE_NAME)
      .then((cache) =>
        fetch(new Request(buildCacheBustedShellUrl('./'), { cache: 'no-store', credentials: 'same-origin' }))
          .then((res) => {
            if (res && res.ok) {
              return cache.put('./', unwrapRedirectedResponse(res.clone()));
            }
            return undefined;
          })
          .catch(() => undefined)
      )
      .catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('jtt-html-pages-') && k !== HTML_CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .catch(() => undefined)
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'CLEAR_HTML_CACHE') {
    event.waitUntil(caches.delete(HTML_CACHE_NAME).catch(() => undefined));
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.mode !== 'navigate' || req.method !== 'GET') return;

  let reqUrl;
  try {
    reqUrl = new URL(req.url);
  } catch {
    return;
  }
  if (reqUrl.origin !== self.location.origin) return;

  const shellKey = getNormalizedShellPath(reqUrl);
  const bustedShellUrl = buildCacheBustedShellUrl(shellKey);

  event.respondWith(
    (async () => {
      try {
        const rawRes = await fetchFreshHtml(bustedShellUrl);
        const contentType = rawRes.headers.get('content-type') || '';
        const cleanRes = unwrapRedirectedResponse(rawRes);
        if (cleanRes.ok && contentType.includes('text/html')) {
          const copy = cleanRes.clone();
          event.waitUntil(
            caches
              .open(HTML_CACHE_NAME)
              .then((cache) => cache.put(shellKey, copy))
              .catch(() => undefined)
          );
        }
        return cleanRes;
      } catch {
        const cache = await caches.open(HTML_CACHE_NAME);
        const cached = (await cache.match(shellKey)) || (await cache.match('./'));
        if (cached) return cached;
        const anyCached = await caches.match(shellKey);
        if (anyCached) return anyCached;
        return fetch(req);
      }
    })()
  );
});

// Receive background Firebase Cloud Messaging (FCM) Web Push payloads when the app is closed or phone is locked.
self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json() || {};
    } catch {
      try {
        payload = { data: { body: event.data.text() } };
      } catch {
        payload = {};
      }
    }
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = data.title || notif.title || 'Court Captain Update';
  const body = data.body || notif.body || 'Tap to view the latest match update.';
  const tag = data.tag || notif.tag || 'jtt-push-alert';
  const parsedStep =
    typeof data.step === 'number'
      ? data.step
      : typeof data.step === 'string' && data.step !== '' && !Number.isNaN(Number(data.step))
        ? Number(data.step)
        : undefined;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      renotify: true,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      data: {
        teamId: data.teamId || '',
        step: parsedStep,
        checkInSubTab: data.checkInSubTab || undefined,
        url: data.url || './'
      }
    })
  );
});

// Tapping an OS notification brings the PWA/tab to the front and jumps to the right team/tab.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const parsedStep =
    typeof data.step === 'number'
      ? data.step
      : typeof data.step === 'string' && data.step !== '' && !Number.isNaN(Number(data.step))
        ? Number(data.step)
        : undefined;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus().then((focused) => {
            try {
              (focused || client).postMessage({
                type: 'JTT_NOTIFICATION_CLICK',
                teamId: data.teamId || '',
                step: parsedStep,
                checkInSubTab: data.checkInSubTab || undefined
              });
            } catch {
              // Ignore postMessage failures
            }
            return focused || client;
          });
        }
      }
      if (self.clients.openWindow) {
        const targetUrl = data.url || './';
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

