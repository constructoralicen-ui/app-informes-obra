// Service worker mínimo: permite instalar la app en el celular.
// No guarda nada en caché: todo se pide siempre a internet para ver la versión más nueva.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
