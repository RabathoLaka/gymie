// Display only a fixed, non-personal reminder, including on the lock screen.
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Gymie', {
    body: 'Ready for your workout?',
    tag: 'gymie-workout'
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const app = windows.find(client => client.url.startsWith(scope));
    if (app) return app.focus();
    return self.clients.openWindow(scope);
  })());
});
