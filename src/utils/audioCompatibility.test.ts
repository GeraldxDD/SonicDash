import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCompatibleAudio } from './audioCompatibility';

class FakeMedia extends EventTarget {
  constructor(readonly allowed: Set<string>) { super(); }
  crossOrigin = '';
  src = '';
  removeAttribute() { this.src = ''; }
  load() {
    const url = this.src;
    if (url) queueMicrotask(() => this.dispatchEvent(new Event(
      this.crossOrigin === 'anonymous' && this.allowed.has(url) ? 'loadedmetadata' : 'error',
    )));
  }
}

test('finds a compatible rendition and leaves an entirely blocked source alone', async (t) => {
  const original = { url: 'https://example.test/restricted.mp4' };
  const blocked = { url: 'https://example.test/blocked.mp4' };
  const compatible = { url: 'https://example.test/compatible.mp4' };
  const allowed = new Set([compatible.url]);
  const globals = globalThis as Record<string, unknown>;
  for (const [name, value] of Object.entries({
    document: { createElement: () => new FakeMedia(allowed) },
    location: { href: 'https://sonicdash.test/' },
  })) {
    const original = Object.getOwnPropertyDescriptor(globals, name);
    Object.defineProperty(globals, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globals, name, original);
      else delete globals[name];
    });
  }
  assert.equal(await findCompatibleAudio('video', original, [blocked, compatible], new AbortController().signal), compatible);
  assert.equal(await findCompatibleAudio('video', original, [blocked], new AbortController().signal), undefined);
  const cancel = new AbortController();
  cancel.abort();
  assert.equal(await findCompatibleAudio('video', original, [compatible], cancel.signal), undefined);
});
