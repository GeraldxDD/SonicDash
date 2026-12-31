import assert from 'node:assert/strict';
import test from 'node:test';
import { downloadMedia } from '../src/download.js';

const item = {
  title: 'Concierto',
  download: { url: 'https://archive.org/download/example/concierto.mp3', extension: 'mp3' },
};

test('descarga web rechaza páginas de error y archivos que superan el límite antes de guardarlos', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    new Response('<h1>Not a download</h1>', { headers: { 'content-type': 'text/html' } }));
  await assert.rejects(downloadMedia(item), /archivo no está disponible/);
  fetch.mock.mockImplementation(async () => new Response('bytes', {
    headers: { 'content-type': 'audio/mpeg', 'content-length': String(251 * 1024 * 1024) },
  }));
  await assert.rejects(downloadMedia(item), /límite de 250 MB/);
});
