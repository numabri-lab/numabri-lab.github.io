// ヌマブリの service worker (アプリとしてインストールするための小さな仕組み)。
// - このサイト自身の画面ファイル (HTML・CSS・JS・画像) だけを、控えとしてブラウザに保存する。
// - いつもネットの最新版を優先し、つながらないときだけ控えを使う (更新がすぐ反映されるように)。
// - ASB のファイルはここを通らない (ブラウザの中で直接読むため)。外部のサイトへの通信も扱わない。
const CACHE = 'numabri-app-v1.2.0';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(['./', './index.html'])));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      try {
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') {
          const cache = await caches.open(CACHE);
          await cache.put(req, res.clone());
        }
        return res;
      } catch (err) {
        const cached = await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const index = await caches.match('./index.html');
          if (index) return index;
        }
        throw err;
      }
    })(),
  );
});
