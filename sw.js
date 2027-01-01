/* 一度開けば、圏外でもアプリと収録データが開くようにする。お店のデータ（data/shop番号.js）は大きいので、最初には入れず、読み込んだ地域だけを取っておく。地図・道のり・地名は通信が必要。
   __VERSION__ と __FILES__ は tools/build_phone.py が入れる。中身が変わると番号が変わり、新しい版に入れ替わる */
const NAME = 'carcam-bb9eeced96', FILES = ["./", "app.js", "basemap.js", "data/borders.js", "data/camps.js", "data/chargers.js", "data/emp.js", "data/guides.js", "data/hotels.js", "data/lawson.js", "data/noframe.js", "data/other.js", "data/parking.js", "data/rvev.js", "data/rvparks.js", "data/shops.js", "data/sights.js", "data/sites.js", "data/spots.js", "data/subaru.js", "data/tolls.js", "data/update.js", "data/venues.js", "icon/app-180.png", "icon/app-192.png", "icon/app-512.png", "icon/app-mask.png", "icon/icon-small.svg", "icon/icon.svg", "manifest.webmanifest", "phone.css", "phone.js", "planner.js", "style.css", "vendor/leaflet-maplibre-gl.js", "vendor/leaflet.css", "vendor/leaflet.js", "vendor/maplibre-gl.css", "vendor/maplibre-gl.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('carcam-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request).then(n => { if (n.ok && /\/data\/shop\d+\.js$/.test(u.pathname)) { const k = n.clone(); e.waitUntil(caches.open(NAME).then(c => c.put(e.request, k))); } return n; })));
});
