/*
 * Service worker for Mobile MACtion push notifications.
 *
 * It shows all alert categories (game start, scores, news, schedules and
 * media) and opens the matching in-app screen when a reader taps one. Game-start
 * payloads keep ?listen=1, so the game page can start the radio stream.
 */

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }

  const title =
    typeof payload.title === "string" && payload.title ? payload.title : "Mobile MACtion";
  const options = {
    body: typeof payload.body === "string" ? payload.body : "",
    icon: typeof payload.icon === "string" && payload.icon ? payload.icon : "/mac-logo.png",
    tag: typeof payload.tag === "string" ? payload.tag : undefined,
    renotify: Boolean(payload.tag),
    data: {
      url: typeof payload.url === "string" ? payload.url : "/today",
      gameId: typeof payload.gameId === "string" ? payload.gameId : "",
      schoolId: typeof payload.schoolId === "string" ? payload.schoolId : "",
      category: typeof payload.category === "string" ? payload.category : "",
      eventKey: typeof payload.eventKey === "string" ? payload.eventKey : "",
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  let target = "/today";
  if (
    typeof data.url === "string" &&
    data.url.startsWith("/") &&
    !data.url.startsWith("//") &&
    !data.url.includes("#")
  ) {
    target = data.url;
  } else if (typeof data.gameId === "string" && data.gameId) {
    target = `/games/${encodeURIComponent(data.gameId)}?listen=1`;
  } else if (typeof data.schoolId === "string" && data.schoolId) {
    target = `/schools/${encodeURIComponent(data.schoolId)}`;
  }
  const targetUrl = new URL(target, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (!client.url.startsWith(self.location.origin)) continue;
        try {
          if ("navigate" in client) await client.navigate(targetUrl);
          await client.focus();
          return;
        } catch {
          // An old window may be closed mid-focus; try the next one.
        }
      }
      await self.clients.openWindow(targetUrl);
    })(),
  );
});
