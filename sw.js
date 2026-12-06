// ==========================================
// PENGATURAN SERVICE WORKER (PWA) PROFESIONAL
// ==========================================
const CACHE_NAME = 'upzis-kas-pro-v10';
const ASSETS_TO_CACHE = [
    './',
    './index.html',
    './style.css',
    './app.js',
    './manifest.json',
    './icon-192.png',
    './icon-512.png',
    'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
    'https://cdn.jsdelivr.net/npm/chart.js',
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
    'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=Cinzel:wght@600;700;800&display=swap'
];

// Layanan yang SELALU harus langsung ke jaringan (data hidup / API) - tidak boleh di-cache
const BYPASS_HOSTS = [
    'firestore.googleapis.com', 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com',
    'firebasestorage.googleapis.com', 'api.aladhan.com', 'api.telegram.org', 'api.whatsapp.com',
    'googleapis.com/identitytoolkit', 'accounts.google.com', 'apis.google.com'
];

// 1. Install: simpan aset ke cache. Satu aset gagal tidak membatalkan seluruh instalasi.
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) =>
            Promise.allSettled(ASSETS_TO_CACHE.map((url) => cache.add(url)))
        )
    );
    self.skipWaiting();
});

// 2. Activate: hapus cache versi lama
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((names) => Promise.all(names.map((n) => n !== CACHE_NAME ? caches.delete(n) : null)))
    );
    self.clients.claim();
});

// 3. Fetch: NETWORK-FIRST (selalu ambil versi terbaru, cache dipakai saat offline)
self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = req.url;
    if (!url.startsWith('http')) return;
    if (BYPASS_HOSTS.some((h) => url.includes(h))) return;
    if (req.headers.has('range')) return; // audio/video streaming jangan diganggu

    event.respondWith(
        fetch(req).then((res) => {
            if (res && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) {
                const copy = res.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return res;
        }).catch(() =>
            caches.match(req, { ignoreSearch: true }).then((cached) =>
                cached || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())
            )
        )
    );
});
