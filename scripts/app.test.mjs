import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const file = path => new URL('../' + path, import.meta.url);
const read = path => readFileSync(file(path), 'utf8');
const scope = 'https://example.org/gymie/';
const url = path => new URL(path, scope).href;

// Exercise the published worker from a project subdirectory, with network
// disabled and Cache Storage serving the same bytes as the Pages checkout.
function installedWorker() {
  const handlers = {};
  const cache = new Map();
  const storage = {
    async addAll(requests) {
      for (const request of requests) {
        assert.equal(request.credentials, 'omit');
        assert.ok(request.url.startsWith(scope));
        const path = request.url.slice(scope.length);
        assert.match(path, /^(assets\/[\w.-]+|index\.html|manifest\.json|journal\.json|push-sw\.js)$/);
        cache.set(request.url, new Response(readFileSync(file(path))));
      }
    },
    async match(key) { return cache.get(key)?.clone(); },
  };
  const context = vm.createContext({
    self: {
      registration: { scope },
      addEventListener(type, handler) { handlers[type] = handler; },
      skipWaiting() {},
    },
    caches: { async open() { return storage; } },
    fetch: async () => { throw new Error('Offline'); },
    importScripts(path) { vm.runInContext(read(path), context); },
    URL, Request, Response, Headers, AbortController, setTimeout, clearTimeout,
  });
  vm.runInContext(read('sw.js'), context);
  return {
    cache,
    async install() {
      let installed;
      handlers.install({ waitUntil(promise) { installed = promise; } });
      await installed;
    },
    async request(request) {
      let response, settled;
      handlers.fetch({
        request,
        respondWith(promise) { response = promise; },
        waitUntil(promise) { settled = promise; },
      });
      await settled;
      return response;
    },
  };
}

test('published shell resolves offline under /gymie/ including all iOS launch images', async () => {
  const app = installedWorker();
  await app.install();
  const html = read('index.html');
  assert.match(html, /<meta name="robots" content="noindex/);
  assert.match(html, /<link [^>]*rel="manifest"[^>]*href="\.\/manifest\.json"/);
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.display, 'standalone');
  assert.equal((html.match(/rel="apple-touch-startup-image"/g) ?? []).length, 4);
  for (const icon of manifest.icons) assert.ok(app.cache.has(url(icon.src)), icon.src);
  for (const [, path] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (path.startsWith('data:image/')) continue;
    assert.ok(app.cache.has(url(path)), 'Missing offline file ' + path);
  }
  const entry = html.match(/<script [^>]*src="([^"]+\.js)"/)?.[1];
  assert.ok(entry);
  assert.ok(/serviceWorker\.register\(["'`]\.\/sw\.js["'`]/.test(read(entry)), 'Register the worker from this project root');
  assert.match(read('sw.js'), /gymie-v14-[a-f\d]{12}/);
  const offline = await app.request({method: 'GET', headers: new Headers(), mode: 'navigate', url: url('?autostart=1')});
  assert.equal(await offline.text(), html);
});

test('the worker ignores authenticated requests and non-public paths', async () => {
  const app = installedWorker();
  assert.equal(await app.request(new Request(url('index.html'), { headers: { Authorization: 'Bearer example' } })), undefined);
  for (const path of ['api/state', '../other-app/index.html', 'media/exercises/leg-press.mp4']) {
    assert.equal(await app.request(new Request(url(path))), undefined);
  }
});

test('all 36 local H.264 videos are available to the worker offline', async () => {
  const app = installedWorker();
  const files = readdirSync(file('media/exercises')).filter(f => f.endsWith('.mp4'));
  assert.equal(files.length, 36);
  for (const name of files) {
    const path = 'media/exercises/' + name;
    const clip = readFileSync(file(path));
    assert.equal(clip.toString('ascii', 4, 8), 'ftyp');
    assert.ok(clip.includes('avc1'), name);
    app.cache.set(url(path), new Response(clip, { headers: { 'Content-Type': 'video/mp4' } }));
    const response = await app.request(new Request(url(path), { method: 'HEAD' }));
    assert.equal(response?.status, 200, path);
    assert.equal(response.headers.get('Content-Length'), String(clip.length));
    assert.equal(await response.text(), '');
  }
});

test('Safari byte probes return the requested range and valid metadata', async () => {
  const app = installedWorker();
  const path = url('media/exercises/bb-squat.mp4');
  app.cache.set(path, new Response('0123456789', { headers: { 'Content-Type': 'video/mp4' } }));
  for (const [range, status, body, contentRange] of [
    [null, 200, '0123456789', null],
    ['bytes=0-1', 206, '01', 'bytes 0-1/10'],
    ['bytes=-2', 206, '89', 'bytes 8-9/10'],
    ['bytes=8-', 206, '89', 'bytes 8-9/10'],
    ['bytes=9-20', 206, '9', 'bytes 9-9/10'],
    ['bytes=13-', 416, '', 'bytes */10'],
    ['bytes=8-1', 416, '', 'bytes */10'],
  ]) {
    const response = await app.request(new Request(path, { headers: range ? { Range: range } : {} }));
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Content-Range'), contentRange);
    assert.equal(response.headers.get('Content-Length'), String(body.length));
    assert.equal(await response.text(), body);
  }
});
