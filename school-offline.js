'use strict';

const scope = self.registration.scope;
const cacheName = 'school-offline-3.8:' + scope;
const indexUrl = new URL('index.html', scope).href;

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

async function store(cache, url, expectedBuild, refresh) {
  const source = new URL(url === scope ? indexUrl : url);
  source.searchParams.set('u', Date.now());
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(source.href, {cache: 'no-store', signal: controller.signal});
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw Error('invalid response');
    const html = await response.clone().text();
    const build = /const BUILD='(\d{8}\.\d{4})';/.exec(html)?.[1];
    if (!build || !/const APPVER='[0-9.]+';/.test(html) || !html.includes('prepare-school-offline')) {
      throw Error('invalid app page');
    }
    if (expectedBuild && build < expectedBuild) throw Error('requested build is unavailable');
    const previous = await cachedPage(cache, url);
    const previousBuild = previous && /const BUILD='(\d{8}\.\d{4})';/.exec(await previous.text())?.[1];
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
self.addEventListener('message', event => {
  const kind = typeof event.data === 'string' ? event.data : event.data?.kind;
  const expectedBuild = event.data?.expectedBuild;
  const port = event.ports[0];
  if (!port || !event.source?.url || (kind !== 'prepare-school-offline' && kind !== 'refresh-school-offline')) return;
  const url = pageUrl(event.source.url);
  if (!url) return;
  const update = pending.then(async () => {
    const cache = await caches.open(cacheName);
    if (kind === 'refresh-school-offline' || !await cachedPage(cache, url)) {
      await store(cache, url, expectedBuild, kind === 'refresh-school-offline');
    }
  });
  pending = update.catch(() => {});
  event.waitUntil(update.then(() => port.postMessage(true), () => port.postMessage(false)));
});

self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET') return;
  const url = pageUrl(event.request.url);
  if (!url) return;
  event.respondWith((async () => {
    const cached = await cachedPage(await caches.open(cacheName), url);
    return cached || fetch(event.request);
  })());
});
