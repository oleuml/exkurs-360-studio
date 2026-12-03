'use strict';

const scope = new URL(self.registration.scope);
const cachePrefix = 'exkurs-studio:'+scope.href+':';
const cacheName = cachePrefix+'7';
const shell = new URL('index.html',scope);
const pendingShell = new URL('index.html?exkurs-pending-update=1',scope).href;
const staticAssets = new Set([
  'manifest.webmanifest','icons/exkurs-192.png','icons/exkurs-512.png','icons/exkurs-maskable.png'
].map(path => new URL(path,scope).href));
let checkingShell = null;

self.addEventListener('install',event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const entries = [shell.href,...staticAssets].map(url => new Request(url,{cache:'reload'}));
    await cache.addAll(entries);
  })());
});

self.addEventListener('activate',event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function checksum(response) {
  const digest = await crypto.subtle.digest('SHA-256',await response.arrayBuffer());
  return new Uint8Array(digest).join(',');
}

async function checkShellUpdate() {
  const cache = await caches.open(cacheName);
  try {
    const latest = await fetch(shell.href,{cache:'no-cache'});
    if (latest.ok && !latest.redirected && latest.headers.get('content-type')?.includes('text/html')) {
      const current = await cache.match(shell.href);
      if (current && await checksum(current) !== await checksum(latest.clone())) {
        await cache.put(pendingShell,latest);
      } else {
        if (!current) await cache.put(shell.href,latest);
        await cache.delete(pendingShell);
      }
    }
  } catch {
    // A previously downloaded update can still be applied while offline.
  }
  return Boolean(await cache.match(pendingShell));
}

async function applyShellUpdate(client) {
  if (checkingShell) await checkingShell;
  const cache = await caches.open(cacheName);
  const next = await cache.match(pendingShell);
  if (!next) {
    client?.postMessage({type:'UPDATE_UNAVAILABLE'});
    return;
  }
  await cache.put(shell.href,next);
  await cache.delete(pendingShell);
  const clients = await self.clients.matchAll({type:'window'});
  for (const window of clients) window.postMessage({type:'UPDATE_APPLIED'});
}

self.addEventListener('message',event => {
  switch (event.data?.type) {
    case 'CHECK_UPDATE':
      checkingShell ??= checkShellUpdate().finally(() => {checkingShell = null;});
      event.waitUntil(checkingShell.then(available => {
        if (available) event.source?.postMessage({type:'UPDATE_AVAILABLE'});
      }).catch(() => {}));
      break;
    case 'APPLY_UPDATE':
      event.waitUntil(applyShellUpdate(event.source).catch(() => {
        event.source?.postMessage({type:'UPDATE_UNAVAILABLE'});
      }));
      break;
    case 'ACTIVATE_UPDATE':
      event.waitUntil(self.skipWaiting());
      break;
  }
});

self.addEventListener('fetch',event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;
  const appNavigation = request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === shell.pathname);
  if (!appNavigation && !staticAssets.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(appNavigation ? shell.href : request)) ?? fetch(request);
  })());
});
