/* 우리집 가계부 — 앱 설치용 서비스 워커 (빌드 202612241017)
   인터넷이 되면 항상 서버의 최신 파일을 쓰고, 끊겼을 때만 기기에 보관한 파일로 열어요.
   내역 데이터는 여기서 다루지 않아요(Firebase가 따로 저장·동기화해요). */
const CACHE = 'ledger-202612241017';
const FILES = ['./', './index.html', './manifest.webmanifest'];
const ICONS = ['./icon-house-192.png', './icon-house-512.png'];
self.addEventListener('install', e => {
  // 아이콘은 하나쯤 빠져 있어도 앱은 열리게 따로 담아요
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES).then(() => Promise.all(ICONS.map(f => c.add(f).catch(() => {}))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('ledger-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return; // Firebase·Google 요청은 건드리지 않아요
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })
      .then(hit => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});
