import assert from 'node:assert/strict';
import test from 'node:test';
import { audiusTrack, bestSource, commonsVideo, loadCatalog } from '../src/catalog.js';

const track = { id: 'ABC', is_streamable: true, title: 'Jazz en vivo', user: { name: 'Grupo' } };
const video = {
  pageid: 22, title: 'File:Concierto.webm',
  videoinfo: [{
    url: 'https://upload.wikimedia.org/concierto.webm?utm_source=commons.wikimedia.org',
    thumburl: 'https://thumb.wikimedia.org/concierto.jpg',
    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Concierto.webm',
    extmetadata: { Artist: { value: '<a>Grupo</a>' }, LicenseShortName: { value: 'CC BY 4.0' } },
    derivatives: [
      { src: 'https://upload.wikimedia.org/1080.webm', height: 1080, type: 'video/webm; codecs="vp9"' },
      { src: 'https://upload.wikimedia.org/480.mp4', height: 480, type: 'video/mp4' },
      { src: 'https://upload.wikimedia.org/720.webm', height: 720, type: 'video/webm; codecs="vp9"' },
      { src: 'https://another.example/2160.webm', height: 2160, type: 'video/webm' },
      { src: 'https://upload.wikimedia.org/480.webm', height: 480, type: 'video/webm' },
    ],
  }],
};

test('solo muestra pistas de reproducción pública en Audius', () => {
  assert.match(audiusTrack(track).sources[0].url, /^https:\/\/api\.audius\.co\/v1\/tracks\/ABC\/stream/);
  for (const data of [{ stream_conditions: { purchase: true } }, { is_unlisted: true },
    { access: { stream: false } }, { id: '../escape' }, { is_streamable: false }]) {
    assert.equal(audiusTrack({ ...track, ...data }), null);
  }
});

test('usa resoluciones reales, filtra URLs inesperadas y adapta el valor inicial al códec', () => {
  const result = commonsVideo(video);
  assert.deepEqual(result.sources.map((source) => source.id), ['480', '720', '1080', 'original']);
  assert.equal(result.artist, 'Grupo');
  assert.equal(result.image, video.videoinfo[0].thumburl);
  assert.equal(result.license, 'CC BY 4.0');
  assert.equal(bestSource(result.sources, () => true).id, '720');
  assert.equal(bestSource(result.sources, (type) => type === 'video/mp4').id, '480');
  assert.equal(bestSource(result.sources, () => false).id, 'original');
});

test('reutiliza búsquedas de música equivalentes y pasa la señal de cancelación a fetch', async (t) => {
  const signal = new AbortController().signal;
  const mocked = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).searchParams.get('query'), 'Jazz en vivo');
    assert.equal(options.signal, signal);
    return Response.json({ data: [track] });
  });
  const first = await loadCatalog('music', ' Jazz   en vivo ', '', signal);
  const second = await loadCatalog('music', 'jazz en vivo', '', signal);
  assert.equal(mocked.mock.callCount(), 1);
  assert.equal(first[0].id, second[0].id);
});

test('YouTube requiere clave y texto, y no conserva resultados entre consultas', async (t) => {
  const mocked = t.mock.method(globalThis, 'fetch', async (url) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('videoCategoryId'), '10');
    assert.equal(params.get('videoEmbeddable'), 'true');
    return Response.json({ items: [{ id: { videoId: 'xYU1234a_bc' }, snippet: { title: 'Directo', channelTitle: 'Canal' } }] });
  });
  assert.deepEqual(await loadCatalog('youtube', 'jazz', ''), []);
  assert.deepEqual(await loadCatalog('youtube', '', 'fake-test-key'), []);
  const results = await loadCatalog('youtube', 'jazz', 'fake-test-key');
  assert.equal(results[0].link, 'https://www.youtube.com/watch?v=xYU1234a_bc');
  await loadCatalog('youtube', 'jazz', 'fake-test-key');
  assert.equal(mocked.mock.callCount(), 2);
});
