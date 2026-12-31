import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWebRelease, saveWebCheckpoint, takeWebCheckpoint, UPDATE_CHECKPOINT } from './webRelease';

test('only accepts built same-origin scripts and styles as update preloads', () => {
  const valid = { buildId: 'build-2', assets: ['assets/index-f78.js', 'assets/index-f79.css'] };
  assert.deepEqual(parseWebRelease(valid), valid);
  for (const asset of ['https://elsewhere.test/code.js', 'assets/../bad.js', '/assets/code.js', 'assets/file.apk']) {
    assert.equal(parseWebRelease({ ...valid, assets: [asset] }), undefined);
  }
});

test('only the target build consumes the playback checkpoint, once', (context) => {
  const values = new Map<string, string>();
  const savedDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    setItem: (key: string, value: string) => values.set(key, value),
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
  } });
  context.after(() => {
    if (savedDescriptor) Object.defineProperty(globalThis, 'sessionStorage', savedDescriptor);
    else Reflect.deleteProperty(globalThis, 'sessionStorage');
  });
  values.set(UPDATE_CHECKPOINT, JSON.stringify({
    version: 'build-2', tab: 'music', savedAt: Date.now(), query: 'jazz',
    media: { item: { id: 'dQw4w9WgXcQ', title: 'Song', channel: 'Band', thumbnail: '',
      durationSec: 180, durationText: '3:00', views: 0, viewsText: '', uploaded: '' },
      time: 43, playing: false, music: true, expanded: false },
  }));
  assert.equal(takeWebCheckpoint('build-1'), undefined);
  const restored = takeWebCheckpoint('build-2');
  assert.equal(restored?.tab, 'home');
  assert.equal(restored?.media?.time, 43);
  assert.equal(restored?.media?.music, true);
  assert.equal(takeWebCheckpoint('build-2'), undefined);
  assert.ok(saveWebCheckpoint({ version: 'build-2', previousVersion: 'build-1', tab: 'home', query: 'busqueda', queue: [] }));
  assert.equal(takeWebCheckpoint('build-1'), undefined);
  const updated = takeWebCheckpoint('build-3');
  assert.equal(updated?.query, 'busqueda');
  assert.deepEqual(updated?.queue, []);
});
