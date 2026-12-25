/* KIA calendar 오프라인 캐시 (Service Worker) — v17
 * index.html과 같은 폴더에 올리면 자동 등록됩니다.
 * 페이지(HTML)는 네트워크 우선(no-store) → 항상 최신 index.html을 먼저 받고,
 * 오프라인이거나 네트워크가 너무 느릴 때만 캐시로 엽니다.
 *   → 카렌더를 새로 올려도 sw.js의 캐시 버전을 매번 올리지 않아도 다음 접속에 바로 새 화면이 열립니다.
 * 그 밖의 같은 출처 정적 파일은 캐시 우선으로 응답합니다.
 */
const CACHE_NAME = 'kia-calendar-cache-v17';
const CORE_ASSETS = ['./', './index.html', './icon-180.png', './icon-192.png', './icon-512.png'];
const NETWORK_TIMEOUT_MS = 4500;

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

// 페이지(HTML) 네트워크 우선:
//  1) 네트워크에서 no-store로 받아 브라우저 HTTP 캐시(max-age)를 건너뛰고 최신본을 받음
//  2) 받으면 캐시에도 저장하고 그 응답을 반환
//  3) 실패(오프라인)하거나 NETWORK_TIMEOUT_MS 안에 응답이 없으면 캐시로 폴백
function networkFirstHtml(request) {
  return new Promise(function (resolve) {
    let done = false;
    let timer = null;
    function finish(res) {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      resolve(res);
    }
    function fromCache() {
      return caches.match(request, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        return caches.match('./index.html').then(function (hit2) {
          return hit2 || caches.match('./');
        });
      });
    }
    timer = setTimeout(function () {
      fromCache().then(function (hit) {
        if (hit) finish(hit);
      }).catch(function () {});
    }, NETWORK_TIMEOUT_MS);
    fetch(request, { cache: 'no-store' }).then(function (res) {
      if (res && res.ok) {
        // 요청 URL과 함께 대표 주소('./index.html', './')도 항상 새 본으로 갱신해 두어
        // 오프라인 폴백이 언제나 최신 화면을 열도록 함
        const c1 = res.clone();
        const c2 = res.clone();
        const c3 = res.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(request, c1).catch(function () {});
          cache.put('./index.html', c2).catch(function () {});
          cache.put('./', c3).catch(function () {});
        }).catch(function () {});
      }
      finish(res);
    }).catch(function () {
      fromCache().then(function (hit) {
        finish(hit || Response.error());
      }).catch(function () {
        finish(Response.error());
      });
    });
  });
}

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
    event.respondWith(networkFirstHtml(req));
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
