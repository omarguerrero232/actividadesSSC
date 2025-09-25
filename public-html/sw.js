const CACHE_NAME = "lista-nombres-v30";
const ASSETS = [
  "/proyecto/index.php",
  "/proyecto/app.js",
  "/proyecto/manifest.json",
  "/proyecto/icon-192x192.png",
  "/proyecto/icon-512x512.png",
  "/proyecto/desk.jpg",
  "/proyecto/phone.jpeg",
];


self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => console.log("✅ Assets cacheados correctamente"))
      .catch((err) => console.error("❌ Falló el cacheo inicial de assets:", err))
  );
});



// Activar y limpiar caché viejo
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME)
          .map((k) => {
            console.log("🗑️ Borrando caché viejo:", k);
            return caches.delete(k);
          })
      )
    )
  );
});

self.addEventListener("fetch", (event) => {
  // Permitir que las peticiones POST/PUT/DELETE pasen a la red (o fallen si no hay conexión)
  // para que la lógica de Background Sync en app.js pueda capturar el error.
  // No usamos event.respondWith() para estas, dejamos que el navegador las maneje.
  if (event.request.method === 'POST' || event.request.method === 'PUT' || event.request.method === 'DELETE') {
    // Si quisiéramos una gestión más compleja, aquí se haría.
    // Por ahora, para que Background Sync funcione, simplemente no lo interceptamos.
    // El `catch` en app.js se encargará del fallo offline.
    return; 
  }

  const url = new URL(event.request.url);

  // Dejar pasar estas rutas siempre a la red (no responder con cache)
  if (url.pathname.endsWith('/logout.php') || 
      url.pathname.endsWith('/federacion.php') ||
      url.search.includes('logout=true')
  ) {
    // permitimos que la petición vaya a la red sin interceptarla
    return; // si no quieres ningún handler para esas rutas
  }

  if (url.pathname.includes("__vscode_livepreview_injected_script")) {
    return;
  }

  
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() => { // Estrategia Network First para navegación
        return caches.match("/proyecto/index.php").then((cachedPage) => {
          if (cachedPage) {
            return cachedPage;
          }
          
          return new Response(
            "<h1>Offline</h1><p>No se pudo cargar la página porque no está en caché.</p>",
            { headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        });
      })
    );
    return;
  }

  // 🔹 Estrategia Network First para la API de tareas
  if (url.pathname.endsWith("/tareas.php")) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          // Si la red responde, actualizamos el caché y devolvemos la respuesta de red
          return caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, networkResponse.clone());
            return networkResponse;
          });
        })
        .catch(() => {
          // Si la red falla (offline), buscamos en el caché como fallback
          return caches.match(event.request).then((cachedResponse) => {
            return cachedResponse || new Response(JSON.stringify({ status: "error", message: "Offline" }), { headers: { "Content-Type": "application/json" } });
          });
        })
    );
    return;
  }

  // 🔹 Para otros recursos (scripts, imágenes, etc.)
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(event.request)
        .then((networkResponse) => {
          // Solo cachear respuestas de peticiones http/https
          if (!event.request.url.startsWith('http')) {
            return networkResponse; // No intentar cachear, solo devolver
          }
          return caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, networkResponse.clone());
            return networkResponse;
          });
        })
        .catch(() => {
          // fallback para recursos (ej: imágenes rotas)
          return new Response("", { status: 200, statusText: "Offline" });
        });
    })
  );
});

// ----- Background Sync -----
self.addEventListener('sync', (event) => {
  console.log('🔄 Evento Sync recibido:', event.tag);
  
  // Usamos una sola etiqueta de sync para todas las operaciones de tareas.
  // El Service Worker notificará a los clientes (pestañas abiertas) para que
  // ellos ejecuten la lógica de sincronización, ya que tienen acceso a localStorage.
  if (event.tag === 'sync-tasks') {
    event.waitUntil(notifyClientsToSync());
  }
});

/**
 * Busca todas las pestañas abiertas de la aplicación y les envía un mensaje
 * para que inicien el proceso de sincronización.
 */
function notifyClientsToSync() {
  return self.clients.matchAll({
    includeUncontrolled: true,
    type: 'window',
  }).then(clients => {
    clients.forEach(client => {
      // El cliente (app.js) debe escuchar este mensaje para llamar a flushQueues()
      client.postMessage({ type: 'SYNC_NOW' });
    });
  });
}