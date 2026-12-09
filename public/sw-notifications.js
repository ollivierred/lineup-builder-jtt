// Service worker notification click handler imported into Workbox SW.
// Tapping an OS notification brings the PWA/tab to the front and jumps to the right team/tab.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus().then((focused) => {
            try {
              (focused || client).postMessage({
                type: 'JTT_NOTIFICATION_CLICK',
                teamId: data.teamId || '',
                step: typeof data.step === 'number' ? data.step : undefined,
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
