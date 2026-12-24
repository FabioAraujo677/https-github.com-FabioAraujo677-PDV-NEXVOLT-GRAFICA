const CACHE_NAME = 'grafica-vendas-v2';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-512.png'
];

// Instala o service worker, prepara o cache essencial e assume imediatamente sem esperar abas fecharem
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.all(
        ASSETS_TO_CACHE.map((asset) =>
          cache.add(new Request(asset, { cache: 'no-cache' })).catch((err) => {
            console.warn(`[PWA Service Worker] Falha ao cachear ativo resiliente: ${asset}`, err);
          })
        )
      );
    }).then(() => self.skipWaiting())
  );
});

// Ativa o service worker, apaga TODOS os caches de versões antigas e controla imediatamente os clientes abertos
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            return caches.delete(cache);
          }
          return Promise.resolve(false);
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Permite que o app solicite ativação imediata quando uma nova versão terminar de instalar
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Interceptador Network-First para HTML, JS, CSS e estáticos; bypass total para APIs, SuperDB e dev
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Nunca interceptar ou cachear dev, APIs do servidor, SuperDB ou requisições não-GET (preserva segurança e RLS)
  if (
    url.pathname.includes('/src/') ||
    url.pathname.startsWith('/src') ||
    url.pathname.includes('node_modules') ||
    url.pathname.includes('@vite') ||
    url.pathname.includes('@react-refresh') ||
    url.searchParams.has('t') ||
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.port === '3000' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/api/') ||
    url.hostname.includes('superdb.com.br') ||
    url.hostname.includes('supabase.co') ||
    request.method !== 'GET'
  ) {
    return;
  }

  // Estratégia Network-First para navegação (index.html) e arquivos principais da aplicação (JS/CSS/JSON/manifest)
  const isNavigation =
    request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/index.html';

  event.respondWith(
    fetch(new Request(request, { cache: 'no-cache' }))
      .then((networkResponse) => {
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          (networkResponse.type === 'basic' || isNavigation) &&
          !url.pathname.endsWith('.ts') &&
          !url.pathname.endsWith('.tsx')
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          if (isNavigation) {
            return (
              caches.match('/index.html') ||
              caches.match('/') ||
              new Response('Offline', {
                status: 503,
                headers: { 'Content-Type': 'text/html; charset=utf-8' }
              })
            );
          }
          return Response.error();
        });
      })
  );
});
