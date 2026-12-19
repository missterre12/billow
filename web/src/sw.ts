/// <reference lib="webworker" />
// Service worker: offline cache for the app shell + Web Push notifications.
import { cleanupOutdatedCaches, precacheAndRoute } from "workbox-precaching";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(self.clients.claim()); });

self.addEventListener("push", (event) => {
    let data: { title?: string; body?: string; url?: string } = {};
    try { data = event.data?.json() ?? {}; } catch { data = { body: event.data?.text() }; }
    event.waitUntil(
        self.registration.showNotification(data.title ?? "StrukPintar", {
            body: data.body ?? "",
            icon: "/icon-192.png",
            badge: "/icon-192.png",
            tag: `tx-${Date.now()}`,
            data: { url: data.url ?? "/" },
        }),
    );
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const url = (event.notification.data?.url as string) ?? "/";
    event.waitUntil((async () => {
        const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const c of all) {
            if ("focus" in c) { (c as WindowClient).navigate(url); return (c as WindowClient).focus(); }
        }
        return self.clients.openWindow(url);
    })());
});
