// Service worker da Agenda: recebe as notificações push
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let dados = {};
  try {
    dados = event.data ? event.data.json() : {};
  } catch {
    dados = { title: "Agenda", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(dados.title || "Agenda", {
        body: dados.body || "",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: dados.tag,
        silent: !!dados.silenciosa,
        data: { url: dados.url || "/" },
      });
      // Notificações de "voltou para a agenda" se fecham sozinhas (se o celular deixar)
      if (dados.fecharEm && dados.tag) {
        await new Promise((r) => setTimeout(r, dados.fecharEm));
        const abertas = await self.registration.getNotifications({ tag: dados.tag });
        abertas.forEach((n) => n.close());
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((janelas) => {
      for (const j of janelas) {
        if ("focus" in j) {
          j.navigate(url);
          return j.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
