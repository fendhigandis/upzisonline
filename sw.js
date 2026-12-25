// ==========================================
// PENGATURAN SERVICE WORKER (PWA) PROFESIONAL
// ==========================================
const CACHE_NAME = 'upzis-kas-pro-v11';

const ASSETS_TO_CACHE = [
    './',
    './index.html',
    './style.css?v=enterprise_v19',
    './app.js?v=enterprise_v19',
    './manifest.json',
    'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js',
    'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js',
    'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js',
    './icon-192.png',
    './icon-512.png',
    'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
    'https://cdn.jsdelivr.net/npm/chart.js',
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
    'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=Cinzel:wght@600;700;800&family=Amiri:wght@400;700&display=swap'
];

// Layanan yang HARUS selalu lewat jaringan (data real-time / API)
const NETWORK_ONLY = ['firestore.googleapis.com', 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com', 'firebasestorage.googleapis.com', 'api.aladhan.com', 'nominatim.openstreetmap.org', 'api.telegram.org', 'islamcan.com'];

// 1. Install: simpan aset satu per satu (satu aset gagal tidak membatalkan seluruh instalasi)
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => Promise.all(ASSETS_TO_CACHE.map((url) => cache.add(url).catch(() => console.log('[PWA] Gagal cache:', url)))))
    );
    self.skipWaiting();
});

// 2. Activate: hapus cache versi lama
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((names) => Promise.all(names.map((n) => (n !== CACHE_NAME ? caches.delete(n) : null))))
    );
    self.clients.claim();
});

// 3. Fetch: file aplikasi (satu domain) = jaringan dulu agar selalu versi terbaru, cadangan cache saat offline;
//    pustaka/font eksternal = cache dulu.
self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET' || req.headers.has('range')) return;
    const url = req.url;
    if (!url.startsWith('http') || NETWORK_ONLY.some((d) => url.includes(d))) return;

    const sameOrigin = new URL(url).origin === self.location.origin;
    const simpan = (res) => {
        if (res && res.status === 200) { const salinan = res.clone(); caches.open(CACHE_NAME).then((c) => c.put(req, salinan)).catch(() => {}); }
        return res;
    };

    if (sameOrigin) {
        event.respondWith(
            fetch(req).then(simpan).catch(() =>
                caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)).then((hit) => hit || new Response('', { status: 503, statusText: 'Offline' }))
            )
        );
    } else {
        event.respondWith(
            caches.match(req).then((hit) => hit || fetch(req).then(simpan)).catch(() => new Response('', { status: 503, statusText: 'Offline' }))
        );
    }
});
