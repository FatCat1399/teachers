'use strict';

const scope = self.registration.scope;
const cacheName = 'school-offline-3.8:' + scope;
const indexUrl = new URL('index.html', scope).href;
const recoveryBuild = '20261202.1005';

function pageUrl(input) {
  const url = new URL(input);
  url.search = '';
  url.hash = '';
  if (url.origin !== self.location.origin || !url.href.startsWith(scope)) return null;
  return url.href === indexUrl ? scope : url.href;
}

function cachedPage(cache, url) {
  return cache.match(url).then(response => response || (url === scope ? cache.match(indexUrl) : undefined));
}

function appBuild(html) {
  return /const BUILD='(\d{8}\.\d{4})';/.exec(html)?.[1];
}

async function store(cache, url, expectedBuild, refresh, timeout = 45000) {
  const source = new URL(url === scope ? indexUrl : url);
  source.searchParams.set('u', Date.now());
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(source.href, {cache: 'no-store', signal: controller.signal});
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw Error('invalid response');
    const html = await response.clone().text();
    const build = appBuild(html);
    if (!build || !/const APPVER='[0-9.]+';/.test(html) || !html.includes('prepare-school-offline')) {
      throw Error('invalid app page');
    }
    if (expectedBuild && build < expectedBuild) throw Error('requested build is unavailable');
    const previous = await cachedPage(cache, url);
    const previousBuild = previous && appBuild(await previous.text());
    if (previousBuild && (build < previousBuild || (refresh && !expectedBuild && build === previousBuild))) {
      throw Error('no newer build');
    }
    await cache.put(url, response);
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

let pending = Promise.resolve();
function queueUpdate(operation) {
  const update = pending.then(operation);
  pending = update.catch(() => {});
  return update;
}

self.addEventListener('message', event => {
  const kind = typeof event.data === 'string' ? event.data : event.data?.kind;
  const expectedBuild = event.data?.expectedBuild;
  const port = event.ports[0];
  if (!port || !event.source?.url || (kind !== 'prepare-school-offline' && kind !== 'refresh-school-offline')) return;
  const url = pageUrl(event.source.url);
  if (!url) return;
  const update = queueUpdate(async () => {
    const cache = await caches.open(cacheName);
    if (kind === 'refresh-school-offline' || !await cachedPage(cache, url)) {
      await store(cache, url, expectedBuild || (url === scope && kind === 'refresh-school-offline' ? recoveryBuild : undefined), kind === 'refresh-school-offline');
    }
  });
  event.waitUntil(update.then(() => port.postMessage(true), () => port.postMessage(false)));
});

self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET') return;
  const url = pageUrl(event.request.url);
  if (!url) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cachedPage(cache, url);
    if (!cached) return fetch(event.request);
    if (url === scope) {
      try {
        const build = appBuild(await cached.clone().text());
        if (build && build < recoveryBuild) {
          await queueUpdate(async () => {
            const current = await cachedPage(cache, url);
            if (!current || appBuild(await current.text()) < recoveryBuild) {
              await store(cache, url, recoveryBuild, true, 8000);
            }
          });
          return (await cachedPage(cache, url)) || cached;
        }
      } catch {
        return cached;
      }
    }
    return cached;
  })());
});
