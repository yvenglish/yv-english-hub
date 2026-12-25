// Register before importing FCM so its default click handler cannot override routing.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.stopImmediatePropagation();
  const data = event.notification.data || {};
  const raw = data.link || data.FCM_MSG?.data?.link || data.FCM_MSG?.fcmOptions?.link || '/';
  let destination = new URL('/', self.location.origin);
  try {
    const target = new URL(raw, self.location.origin);
    if (target.origin === self.location.origin) destination = target;
  } catch { /* Invalid destinations return to Home. */ }
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(client => client.url === destination.href) || windows.find(client => new URL(client.url).origin === destination.origin && 'focus' in client);
    if (open) {
      if (open.url !== destination.href && 'navigate' in open) {
        try { const navigated = await open.navigate(destination.href); if (navigated) return navigated.focus(); } catch { /* Open a new window if navigation is unavailable. */ }
      } else return open.focus();
    }
    return clients.openWindow(destination.href);
  })());
});

importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

const firebaseConfig = {
  apiKey: "AIzaSyDcwGG7pZu_coWB2G_vtI99LurRCZijFVw",
  authDomain: "yv-hub-2253d.firebaseapp.com",
  projectId: "yv-hub-2253d",
  storageBucket: "yv-hub-2253d.firebasestorage.app",
  messagingSenderId: "715533060042",
  appId: "1:715533060042:web:7a3e88ed4085258ad8f133",
  measurementId: "G-5RL7T9E1SY"
};

firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Received background message ', payload);
  
  // Lembretes do servidor chegam só com "data"; mensagens com "notification" o próprio FCM já exibe
  if (payload.notification) return;
  const data = payload.data || {};

  return self.registration.showNotification(data.title || 'YV Language Club', {
    body: data.body,
    icon: '/logocircular.jpeg',
    ...(data.actionTitle ? { actions: [{ action: data.actionId || 'open', title: data.actionTitle }] } : {}),
    ...(data.tag ? { tag: data.tag } : {}),
    data: { link: data.link || '/' }
  });
});
