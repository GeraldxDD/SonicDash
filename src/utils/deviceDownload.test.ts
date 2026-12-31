import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { StreamFormat, VideoItem } from '../types';
import { fetchDeviceFile, prepareDeviceDownload } from './deviceDownload';

const video: VideoItem = {
  id: 'video000001', title: 'Example video', channel: 'Demo', thumbnail: '',
  durationSec: 20, durationText: '0:20', views: 0, viewsText: '', uploaded: '',
};
const format: StreamFormat = {
  itag: 18, qualityLabel: '360p', tierLabel: 'SD', container: 'MP4', mimeType: 'video/mp4',
  bitrate: 1000, contentLength: 500, hasVideo: true, hasAudio: true, estimatedBytes: 500,
};

test('the device link uses the requested server job, even when another file finishes first', async (t) => {
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms === 1500 ? 1 : ms), clearTimeout },
  });
  t.after(() => {
    if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  const prepared = { id: 'target', status: 'completed', fileName: 'Example video.mp4' };
  const other = { id: 'other', status: 'completed', fileName: 'Unrelated.mp4' };
  let polls = 0;
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    assert.equal(url, '/api/downloads');
    if (init?.method === 'POST') {
      assert.equal(JSON.parse(String(init.body)).videoId, video.id);
      return Response.json({ job: { id: 'target', status: 'queued' } }, { status: 201 });
    }
    polls++;
    return Response.json({ jobs: [other, polls === 1 ? { id: 'target', status: 'muxing' } : prepared] });
  });
  const signal = new AbortController().signal;
  assert.deepEqual(await prepareDeviceDownload(video, format, signal), {
    href: '/api/downloads/target/file', filename: 'Example video.mp4',
  });
  assert.equal(polls, 2);
});

test('a Pages media response becomes a local file link and an HTML error never does', async (t) => {
  const source = 'https://media.example.test/demo.mp3';
  const bytes = new Uint8Array([73, 68, 51, 4, 0, 0, 0]);
  const realFetch = globalThis.fetch;
  let contentType = 'audio/mpeg';
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, options?: RequestInit) => {
    assert.equal(url, source);
    assert.equal(options?.mode, 'cors');
    return new Response(bytes, { headers: { 'Content-Type': contentType } });
  });
  const signal = new AbortController().signal;
  const file = await fetchDeviceFile(source, 'Demo.mp3', signal);
  try {
    assert.equal(file.filename, 'Demo.mp3');
    assert.equal(new URL(file.href).protocol, 'blob:');
    const media = await realFetch(file.href);
    assert.deepEqual(new Uint8Array(await media.arrayBuffer()), bytes);
  } finally {
    file.release?.();
  }
  contentType = 'text/html';
  await assert.rejects(fetchDeviceFile(source, 'Demo.mp3', signal), /did not return a media file/);
});
