// Service worker: guarda la app en caché para que funcione sin conexión.
// Subí la versión cada vez que cambien los archivos para que los clientes se actualicen.
const CACHE = 'cuentas-v91';
const ASSETS = [
  './',
  'index.html',
  'styles.css?v=91',
  'sync.js?v=91',
  'app.js?v=91',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  // Capturas de la guía de uso, en claro y en oscuro
  ...['total', 'concepto', 'cotizaciones', 'vencimiento', 'revision', 'evolucion', 'balance', 'bancos', 'mas', 'menu'].flatMap(n => [`guia/${n}.webp`, `guia/${n}-oscuro.webp`]),
  'guia/video.webp',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Red primero (para recibir actualizaciones), caché si no hay conexión.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // El video se pide por partes (Range) y pesa: lo maneja el navegador, sin guardarlo en la caché
  if (new URL(req.url).pathname.endsWith('.mp4')) return;
  // cache: 'no-cache' obliga a revalidar con GitHub Pages; sin esto el navegador puede usar
  // por hasta 10 minutos una copia vieja de app.js junto con un index.html nuevo.
  const fresh = req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache' }) : fetch(req, { cache: 'no-cache' });
  e.respondWith(
    fresh
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
