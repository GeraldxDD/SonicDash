import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const scope = 'https://example.test/SonicDash/';
const offlineUrl = new URL('offline.html', scope).href;

function startWorker(network) {
  const handlers = new Map();
  const discarded = [];
  const cached = new Map();
  const self = {
    registration: { scope },
    addEventListener: (name, handler) => handlers.set(name, handler),
    skipWaiting() {},
    clients: { claim() {} },
  };
  const caches = {
    keys: async () => ['sonicdash-pwa:/SonicDash/:old', 'sonicdash-pwa:/Other/:old', 'other-app'],
    open: async () => ({
      add: (request) => cached.set(request.url, 'offline'),
      match: (url) => cached.get(url),
    }),
    delete: (name) => discarded.push(name),
  };
  vm.runInNewContext(script, { self, caches, Request, Response, URL, fetch: network });
  return {
    discarded,
    cached,
    runLifecycle: (name) => new Promise((resolve) => handlers.get(name)({ waitUntil: resolve })),
    request: (url, mode = 'navigate') => {
      let intercepted;
      handlers.get('fetch')({
        request: { url, mode, method: 'GET' },
        respondWith: (response) => { intercepted = response; },
      });
      return intercepted;
    },
  };
}

test('PWA installation caches the offline page and cleans only older caches in its scope', async () => {
  const pwa = startWorker();
  await pwa.runLifecycle('install');
  await pwa.runLifecycle('activate');
  assert.deepEqual([...pwa.cached.keys()], [offlineUrl]);
  assert.deepEqual(pwa.discarded, ['sonicdash-pwa:/SonicDash/:old']);
});

test('PWA uses fresh HTML when online and leaves versions, downloads and media to the network', async () => {
  let online = true;
  const pwa = startWorker(async (request, options) => {
    assert.equal(new URL(request.url).pathname, '/SonicDash/');
    assert.equal(options.cache, 'no-cache');
    if (!online) throw new Error('network down');
    return 'new deployment';
  });
  await pwa.runLifecycle('install');
  assert.equal(await pwa.request(scope + '?sd-build=next'), 'new deployment');
  assert.equal(pwa.request(scope + 'version.json', 'cors'), undefined);
  assert.equal(pwa.request(scope + 'assets/app.js', 'cors'), undefined);
  assert.equal(pwa.request(scope + 'downloads/song.mp3'), undefined);
  assert.equal(pwa.request('https://example.test/Other/'), undefined);
  online = false;
  assert.equal(await pwa.request(scope), 'offline');
});
