/* 우리집 가계부 — 앱 설치용 서비스 워커 (빌드 202612271755)
   기기에 저장해 둔 화면을 먼저 열고, 새 화면이 있는지는 연 뒤에 확인해요. 인터넷이 느리거나 끊겨도 바로 열려요.
   내역 데이터는 여기서 다루지 않아요(Firebase가 따로 저장·동기화해요). */
const BUILD = '202612271755', CACHE = 'ledger-' + BUILD;
const ROOT = new URL('./', location.href).pathname, PAGE = ROOT + 'index.html';
const OTHERS = ['manifest.webmanifest', 'icon-house-192.png', 'icon-house-512.png'];
const box = () => caches.open(CACHE);

/* 받다가 끊긴 반쪽짜리 화면을 저장하면 앱이 안 열리니, 끝까지 온전한 화면만 저장해요 */
const whole = t => t.length > 300000 && t.includes('id="splash"') && /<\/html>\s*$/.test(t.slice(-200));
const buildOf = t => (/<meta name="ledger-build" content="(\d+)">/.exec(t.slice(0, 2000)) || [])[1] || '';
const dateOf = h => Date.parse(h.get('Last-Modified')) || 0;
async function save(t, from){
  const h = { 'Content-Type': 'text/html; charset=utf-8', 'X-Ledger-Build': buildOf(t) };
  for (const k of ['ETag', 'Last-Modified']) { const v = from.get(k); if (v) h[k] = v; }
  await (await box()).put(PAGE, new Response(t, { headers: h }));
}
/* 예전 버전이 저장해 둔 파일 정리. 새 화면을 갖춘 뒤에만, 나보다 오래된 것만 지워요 (지금 설치되고 있는 더 새 버전의 것은 건드리지 않아요) */
async function tidy(){
  if (!await (await box()).match(PAGE)) return;
  for (const k of await caches.keys()) if (k.startsWith('ledger-') && k < CACHE) await caches.delete(k);
}
/* 열려 있는 화면에 '저장해 둔 버전'을 알려요. 다르면 화면이 '새 버전이 준비됐어요'를 보여 줘요 */
async function state(){ const p = await (await box()).match(PAGE); return { t: 'ledger-ver', v: p ? p.headers.get('X-Ledger-Build') || '' : '' }; }
async function tell(){ const m = await state(); for (const w of await clients.matchAll({ type: 'window', includeUncontrolled: true })) w.postMessage(m); }

/* 서버에 새 화면이 있는지 확인. 그대로면 서버가 '그대로예요'라고만 답해서 거의 데이터를 쓰지 않아요 */
let checking = null;
function check(){
  return checking || (checking = (async () => {
    try {
      const old = await (await box()).match(PAGE), tag = old && old.headers.get('ETag');
      const r = await fetch(ROOT, tag ? { cache: 'no-store', headers: { 'If-None-Match': tag } } : { cache: 'no-cache' });
      if (r.status === 304) return true;
      const t = r.status === 200 ? await r.text() : ''; if (!whole(t)) return false;
      if (old ? dateOf(r.headers) < dateOf(old.headers) : buildOf(t) < BUILD) return true;   // 새 파일이 아직 덜 퍼진 서버가 옛 화면을 준 거예요
      const same = !!old && await old.text() === t;
      await save(t, r.headers); if (!same) { await tidy(); await tell(); }
      return true;
    } catch(e) { return false; }
  })().finally(() => { checking = null; }));
}

self.addEventListener('install', e => e.waitUntil((async () => {
  const r = await fetch(ROOT, { cache: 'no-cache' }), t = r.status === 200 ? await r.text() : '';   // 방금 연 주소와 같은 주소라, 처음 설치할 때 또 받지 않아요
  if (!whole(t)) throw new Error('page');              // 제대로 못 받았으면 쓰던 것을 그대로 두고 다음에 다시 해요
  if (buildOf(t) >= BUILD) await save(t, r.headers);
  const c = await box(); await Promise.all(OTHERS.map(f => c.add(ROOT + f).catch(() => {})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => { await tidy(); await self.clients.claim(); await tell(); })()));

async function open(req){
  try { const hit = await (await box()).match(PAGE); if (hit) return hit; } catch(e) {}
  try { return await fetch(req); } catch(e) { return (await caches.match(PAGE)) || (await caches.match(ROOT)) || Response.error(); }
}
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin) return;   // Firebase·Google 요청은 건드리지 않아요
  if (req.mode === 'navigate' && (u.pathname === ROOT || u.pathname === PAGE)) {
    e.respondWith(open(req));
    e.waitUntil(new Promise(r => setTimeout(r, 1500)).then(check));    // 여는 데 방해되지 않게 잠시 뒤에 확인해요
    return;
  }
  e.respondWith(fetch(req).then(res => {
    if (res.status === 200) { const copy = res.clone(); e.waitUntil(box().then(c => c.put(req, copy)).catch(() => {})); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || Response.error())));
});
self.addEventListener('message', e => {
  if (!e.data || e.data.t !== 'ledger-check' || !e.source) return;
  e.waitUntil(check().then(async ok => e.source.postMessage({ ...await state(), ok, asked: !!e.data.asked })));
});
