// AlertLark Agent service worker (push wake-up only).
// Push messages carry no site data, no code and no account details.

self.addEventListener('push', () => {
  self.registration.showNotification('AlertLark approval needed', {
    body: 'Open AlertLark to review a pending change. No site data is sent in this notification.',
    tag: 'alertlark-approval',
    data: { url: './index.html#approval-heading' },
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data?.url || './index.html'));
});
