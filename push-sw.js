// Fixed lock-screen text. Never render or navigate to a payload-supplied URL.
const gymieAlerts = {
  workout: ['train','Ready for today’s session?'],
  coach: ['home','Your scheduled coach session is ready.'],
  goal: ['progress','Review your latest progress.'],
  partner: ['account','Your private challenge has an update.']
};
self.addEventListener('push', event => {
  let requested;
  try { requested = event.data?.json()?.kind; } catch { /* Legacy reminders have no data. */ }
  const kind = Object.hasOwn(gymieAlerts,requested) ? requested : 'workout';
  event.waitUntil(self.registration.showNotification('Gymie', {
    body:gymieAlerts[kind][1],tag:'gymie-'+kind,data:{kind}
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    const requested = event.notification.data?.kind;
    const kind = Object.hasOwn(gymieAlerts,requested) ? requested : 'workout';
    const tab = gymieAlerts[kind][0];
    const windows=await self.clients.matchAll({type:'window'});
    const app=windows.find(client=>client.url.startsWith(scope));
    if(app){
      await app.focus();
      app.postMessage({type:'gymie-open',tab,kind});
      return;
    }
    const url=new URL(scope);
    url.searchParams.set('open',tab);
    url.searchParams.set('reminder',kind);
    return self.clients.openWindow(url.href);
  })());
});
