/* KIA calendar 오프라인 캐시 (Service Worker)
 * index.html과 같은 폴더에 올리면 자동 등록됩니다.
 * 페이지(HTML)는 네트워크 우선 → 항상 최신 index.html을 받고, 오프라인일 때만 캐시로 엽니다.
 * 그 밖의 같은 출처 정적 파일은 캐시 우선으로 응답합니다.
 */
const CACHE_NAME = 'kia-calendar-cache-v13';
const CORE_ASSETS = ['./', './index.html', './index-4.html'];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      // 일부 파일이 없어도 설치는 실패하지 않도록 개별적으로 캐시 시도
      return Promise.all(
        CORE_ASSETS.map(function (url) {
          return cache.add(new Request(url, { cache: 'reload' })).catch(function () {});
        })
      );
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE_NAME) return caches.delete(key);
          return null;
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('message', function (event) {
  if (event.data === 'SKIP_WAITING' || (event.data && event.data.type === 'SKIP_WAITING')) {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }
  if (url.origin !== self.location.origin) return;

  const accept = req.headers.get('accept') || '';
  const isHtml = req.mode === 'navigate' || accept.indexOf('text/html') !== -1;

  if (isHtml) {
    // 네트워크 우선: 새 버전의 index.html을 바로 반영하고 캐시도 갱신
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy);
          }).catch(function () {});
        }
        return res;
      }).catch(function () {
        // 오프라인: 요청한 페이지 → ./index.html → ./ 순서로 캐시에서 찾음
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          if (hit) return hit;
          return caches.match('./index.html').then(function (hit2) {
            return hit2 || caches.match('./');
          });
        });
      })
    );
    return;
  }

  // 그 밖의 정적 요청: 캐시 우선, 없으면 네트워크에서 받아 캐시에 저장
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy);
          }).catch(function () {});
        }
        return res;
      });
    })
  );
});
