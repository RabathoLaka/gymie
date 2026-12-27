'use strict';
importScripts('./push-sw.js');

const CACHE_NAME = 'gymie-v15-a91e9d5deb8e';
const ROOT = self.registration.scope;
const assetURL = path => new URL(path, ROOT).href;
const INDEX = assetURL('index.html');
const SHELL = new Set([
  "index.html",
  "manifest.json",
  "journal.json",
  "push-sw.js",
  "assets/icon-180.png",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/studio.webp",
  "assets/logo.webp",
  "assets/trail.webp",
  "assets/food.webp",
  "assets/community.jpg",
  "assets/apple-splash-iphone-portrait.png",
  "assets/apple-splash-iphone-landscape.png",
  "assets/apple-splash-ipad-portrait.png",
  "assets/apple-splash-ipad-landscape.png",
  "assets/AccountView-Ch-HKwv7.js",
  "assets/FuelView-CkqEHYuK.js",
  "assets/ProgressView-EPOXehmG.js",
  "assets/TrailsView-QVRjR7J1.js",
  "assets/TrainView-Dc5Vnz_H.js",
  "assets/TrainView-HPSEOE00.css",
  "assets/app-sKyuzpkC.css",
  "assets/calculator-3BLjvJvQ.js",
  "assets/circle-check-BcMo8tdh.js",
  "assets/dm-sans-latin-wght-normal-Xz1IZZA0.woff2",
  "assets/drag-measure-CYeEQgMZ.js",
  "assets/esm-CBwkKv0h.js",
  "assets/footprints-DnWEpTzZ.js",
  "assets/gymie-BoP7CSyq.js",
  "assets/info-DrltsEi_.js",
  "assets/layout-fetched-C4R7oOKb.js",
  "assets/lock-DDGfd_4e.js",
  "assets/measure-BvLJzhX2.js",
  "assets/minus-BoVJHaJ8.js",
  "assets/plus-jakarta-sans-latin-wght-normal-eXO_dkmS.woff2",
  "assets/rolldown-runtime-Dl_DZoUm.js",
  "assets/scale-B90SBlhw.js",
  "assets/shuffle-C6c2MdZ1.js",
  "assets/sun-KNbz__qE.js",
  "assets/triangle-alert-BNIAEWz3.js",
  "assets/users-Cxi--Q5B.js",
  "assets/web-rToEEa6h.js"
].map(assetURL));
const VIDEOS = new Set(`
  ankle-mobility arnold-press bb-bench bb-deadlift bb-squat box-jump boxing-rounds
  cable-row calf-extension calf-raise cycling-sprint db-bench db-curl db-lat-raise
  db-row farmers-walk glute-kickback goblet-squat hack-squat hip-thrust incline-db
  kb-swing lat-pulldown leg-curl leg-ext mach-chest mach-ohp pec-deck plank
  preacher-curl pull-up push-up rdl renegade-row sled-push tricep-push
`.trim().split(/\s+/).map(id => assetURL('media/exercises/' + id + '.mp4')));

// All keys are public static files in this registration's scope. Never forward
// cookies, authorisation headers or URL parameters into a cacheable request.
const PUBLIC = { credentials: 'omit', redirect: 'error', cache: 'no-cache' };
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // addAll commits the shell together, preserving the last copy if a file fails.
    await cache.addAll(Array.from(SHELL, url => new Request(url, PUBLIC)));
    await self.skipWaiting();
  })());
});

async function networkFirst(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  let response;
  try {
    response = await fetch(url, { ...PUBLIC, signal: controller.signal });
    if (response.status === 200) {
      const copy = response.clone();
      const saved = caches.open(CACHE_NAME).then(cache => cache.put(url, copy)).catch(() => {});
      return { response, saved };
    }
  } catch { /* Try the last working copy. */ }
  finally { clearTimeout(timer); }
  const cached = await caches.open(CACHE_NAME).then(cache => cache.match(url)).catch(() => null);
  return { response: cached || response || new Response('Gymie is offline', { status: 503 }) };
}

const downloads = new Map();
async function wholeVideo(url, warmSignal) {
  const cache = await caches.open(CACHE_NAME).catch(() => null);
  if (cache) {
    const hit = await cache.match(url).catch(() => null);
    if (hit?.status === 200 && hit.headers.get('Content-Type')?.startsWith('video/mp4')) {
      return hit.blob();
    }
  }
  // Safari often probes bytes 0-1 before requesting the rest. Download one full
  // file per URL and never put a partial 206 response in Cache Storage.
  if (!downloads.has(url)) {
    const job = (async () => {
      const response = await fetch(url, { ...PUBLIC, signal: warmSignal });
      if (response.status !== 200) throw new Error('Incomplete video');
      const blob = await response.blob();
      if (await blob.slice(4, 8).text() !== 'ftyp') throw new Error('Invalid MP4');
      if (cache) {
        const saved = new Response(blob, { headers: { 'Content-Type': 'video/mp4' } });
        await cache.put(url, saved).catch(() => {});
      }
      return blob;
    })();
    downloads.set(url, job.finally(() => downloads.delete(url)));
  }
  return downloads.get(url);
}

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    for (const name of await caches.keys()) {
      if (name !== CACHE_NAME && /^gymie-v1(3$|[45]-[a-f0-9]{12}$)/.test(name)) {
        const old = await caches.open(name);
        if (await old.match(INDEX)) {
          const cache = await caches.open(CACHE_NAME);
          for (const url of VIDEOS) {
            const clip = await old.match(url);
            if (clip?.status === 200) await cache.put(url, clip).catch(()=>{});
          }
          await caches.delete(name);
        }
      }
    }
    // Cache Storage is shared with other projects on this origin. Leave their
    // entries untouched. Warm the small square clips with bounded concurrency.
    const queue = Array.from(VIDEOS);
    const controller = new AbortController();
    // A stalled connection must not indefinitely postpone activation.
    const timer = setTimeout(() => controller.abort(), 30000);
    async function warm() {
      while (queue.length && !controller.signal.aborted) {
        try { await wholeVideo(queue.shift(), controller.signal); }
        catch { /* Missing clips retry on demand. An old complete copy is safe. */ }
      }
    }
    try { await Promise.all(Array.from({ length: 4 }, warm)); }
    finally { clearTimeout(timer); }
  })());
});

async function play(request) {
  let video;
  try { video = await wholeVideo(request.url); }
  catch { return new Response(null, { status: 503 }); }
  const total = video.size;
  const headers = new Headers({
    'Accept-Ranges': 'bytes', 'Content-Type': 'video/mp4', 'Content-Length': String(total)
  });
  if (request.method === 'HEAD') return new Response(null, { headers });
  const range = request.headers.get('Range');
  if (range === null) return new Response(video, { headers });
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  const start = match?.[1] ? Number(match[1]) : Math.max(0, total - Number(match?.[2]));
  const end = match?.[1] && match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
  if (!match || start >= total || start > end) {
    headers.set('Content-Range', 'bytes */' + total);
    headers.set('Content-Length', '0');
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${total}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(video.slice(start, end + 1), { status: 206, headers });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.headers.has('Authorization') || !request.url.startsWith(ROOT)) return;
  if (VIDEOS.has(request.url) && (request.method === 'GET' || request.method === 'HEAD')) {
    event.respondWith(play(request));
    return;
  }
  const target = new URL(request.url);
  const url = request.mode === 'navigate' && (target.origin+target.pathname===ROOT || target.origin+target.pathname===INDEX)
    ? INDEX : request.url;
  if (request.method !== 'GET' || !SHELL.has(url)) return;
  if (url !== INDEX && !url.endsWith('/journal.json')) {
    event.respondWith(caches.open(CACHE_NAME).then(c => c.match(url)).then(hit => hit || fetch(request)));
    return;
  }
  const result = networkFirst(url);
  event.respondWith(result.then(item => item.response));
  event.waitUntil(result.then(item => item.saved));
});
