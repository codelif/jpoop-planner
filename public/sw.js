// keeps one complete copy of the app for offline use. timetable data isn't
// handled here, the page saves that itself (app/hooks/useTimetable.js).
// registered as /sw.js?v=<build>, so every deploy installs a fresh copy.
const CACHE_NAME = `jiit-planner-${new URL(self.location).searchParams.get("v")}`;
const PAGE_TIMEOUT_MS = 3000;

async function saveApp() {
  const page = await fetch("/", { cache: "no-store" });
  if (!page.ok) throw new Error(`page answered ${page.status}`);
  const html = await page.clone().text();
  const assets = new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g));
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll([
    ...assets,
    "/manifest.webmanifest",
    "/web-app-manifest-192x192.png",
  ]);
  // last, so a page is never saved without its scripts
  await cache.put("/", page);
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(saveApp());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)),
        ),
      ),
  );
});

async function openPage(request) {
  const network = fetch(request).then((res) => {
    if (res.status >= 500) throw new Error(`page answered ${res.status}`);
    return res;
  });
  const saved = await caches.match("/");
  if (!saved) return network;
  const timeout = new Promise((resolve) =>
    setTimeout(resolve, PAGE_TIMEOUT_MS, saved),
  );
  return Promise.race([network.catch(() => saved), timeout]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(openPage(request));
  } else if (!url.pathname.startsWith("/api/")) {
    event.respondWith(
      caches.match(request).then((saved) => saved || fetch(request)),
    );
  }
});

self.addEventListener('push', function (event) {
    if (event.data) {
        const data = event.data.json();
        const options = {
            body: data.body,
            icon: data.icon || '/icon.png',
            badge: '/badge.png',
            vibrate: [100, 50, 100],
            data: {
                dateOfArrival: Date.now(),
                primaryKey: '2',
            },
        };
        event.waitUntil(self.registration.showNotification(data.title, options));
    }
});

self.addEventListener('notificationclick', function (event) {
    console.log('Notification click received.');
    event.notification.close();
    event.waitUntil(clients.openWindow('/'));
});
