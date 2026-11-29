// Service worker de l'appli installable. Aucun cache : chaque requête part au réseau,
// sans copie locale de pages connectées ni de liens signés.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Présent pour que Chrome propose l'installation ; ne touche à aucune requête.
self.addEventListener("fetch", () => {});
