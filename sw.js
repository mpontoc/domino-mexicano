
const CACHE_NAME = 'mexiscore-v1';
const ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  'https://cdn.tailwindcss.com',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Outfit:wght@400;600;800&display=swap'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS);
    })
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((response) => {
      // Retorna o cache se encontrar, senão busca na rede
      return response || fetch(event.request).then((fetchResponse) => {
        // Opcional: Cachear novos requests dinamicamente (ex: scripts do esm.sh)
        if (event.request.url.includes('esm.sh') || event.request.url.includes('fonts')) {
          return caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, fetchResponse.clone());
            return fetchResponse;
          });
        }
        return fetchResponse;
      });
    }).catch(() => {
      // Fallback offline se nada funcionar
      return caches.match('/index.html');
    })
  );
});
