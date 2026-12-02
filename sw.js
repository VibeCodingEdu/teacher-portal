/* מעקבית: shows the bot's notifications (yard duty, no duty teacher, lessons without a substitute) even when the page is closed. */
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: "מעקבית", body: e.data ? e.data.text() : "" }; }
  // an open page of ours plays its own chime for it
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => ws.forEach(w => w.postMessage({ type: "push" }))));
  e.waitUntil(self.registration.showNotification(d.title || "מעקבית", {
    body: d.body || "", tag: d.tag || undefined, renotify: !!d.tag, dir: "rtl", lang: "he",
    icon: "icon-192.png", badge: "icon-192.png", data: { url: d.url || "./" },
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope)) return w.focus();
    return clients.openWindow(url);
  }));
});
