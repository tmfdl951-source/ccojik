/* 꼬직 DESK 서비스 워커 — 앱 껍데기를 캐시해서 오프라인에서도 열리게 한다.
   사용자 데이터(localStorage · IndexedDB)는 여기서 손대지 않는다. */

// 새로 배포할 때 이 숫자만 올리면 옛 캐시가 지워진다
const CACHE_NAME = 'ccojik-desk-v22';

// 설치할 때 미리 받아두는 앱 껍데기. 경로는 sw.js 위치 기준.
const FONT_URLS = new Set([
  "https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2201-2@1.0/GangwonEduHyeonokT_OTFMediumA.woff",
  "https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2201-2@1.0/GangwonEdu_OTFBoldA.woff",
  "https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2201-2@1.0/GangwonEdu_OTFLightA.woff",
  "https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2201-2@1.0/GangwonEduSaeeum_OTFMediumA.woff",
  "https://cdn.jsdelivr.net/gh/fonts-archive/GangwonEduPower/GangwonEduPower.woff"
]);
const SHELL = [
  './',
  'index.html',
  'widget.html',
  'manifest.webmanifest',
  'style.css',
  'widget.css',
  'home.css',
  'js/home.js',
  'js/ui.js',
  'js/store.js',
  'js/font-preference.js',
  'js/preset-images-1.js',
  'js/preset-images-2.js',
  'js/preset-images-3.js',
  'js/preset-images-4.js',
  'js/preset-images-5.js',
  'js/db.js',
  'js/leave.js',
  'js/favorites.js',
  'js/cutout.js',
  'js/retouch.js',
  'js/palette.js',
  'js/dday.js',
  'js/frames.js',
  'js/characters.js',
  'js/salary.js',
  'js/translator.js',
  'js/clipboard.js',
  'js/holidays.js',
  'js/calendar.js',
  'js/widget.js',
  'js/pwa.js',
  'assets/characters/web/1x/default-idle.webp',
  'assets/characters/web/1x/default-working.webp',
  'assets/characters/web/1x/default-payday.webp',
  'assets/characters/web/1x/default-offwork.webp',
  'assets/characters/web/2x/default-idle.webp',
  'assets/characters/web/2x/default-working.webp',
  'assets/characters/web/2x/default-payday.webp',
  'assets/characters/web/2x/default-offwork.webp',
  'assets/icons/favicon-32.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-192.png',
  'assets/icons/icon-maskable-512.png',
  'assets/icons/apple-touch-icon.png',
];

/** 코드는 새것부터, 그림은 캐시부터 */
function isCode(url) {
  return /\.(html|js|css|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/');
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // 한 개만 404 나도 설치 전체가 실패하지 않게 따로따로 받는다
    await Promise.all(SHELL.map((path) => cache.add(path).catch(() => null)));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((n) => n.startsWith('ccojik-desk-') && n !== CACHE_NAME)
      .map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 바깥 주소(Pretendard · MediaPipe · 모델)는 건드리지 않는다.
  // 캐시에 넣으려다 실패해서 앱이 죽는 일이 없게 그냥 통과시킨다.
  if (url.origin !== self.location.origin) {
    // Only cache these published webfont requests, not arbitrary external traffic.
    if (req.destination === 'font' && FONT_URLS.has(url.href)) {
      e.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) await cache.put(req, res.clone());
        return res;
      })());
    }
    return;
  }
  // 서비스 워커가 맡은 폴더 밖은 통과
  if (!url.pathname.startsWith(new URL('./', self.location.href).pathname)) return;

  if (isCode(url)) {
    // 코드: 네트워크 먼저, 끊겨 있으면 캐시 (옛 코드가 남지 않게)
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, res.clone());
        }
        return res;
      } catch (err) {
        const hit = await caches.match(req, { ignoreSearch: true });
        if (hit) return hit;
        // 주소만 다른 화면 이동이면 위젯 화면을 대신 보여준다
        if (req.mode === 'navigate') {
          const shell = await caches.match('widget.html', { ignoreSearch: true });
          if (shell) return shell;
        }
        throw err;
      }
    })());
    return;
  }

  // 그림·폰트 같은 정적 파일: 캐시 먼저
  e.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res && res.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(req, res.clone());
    }
    return res;
  })());
});
