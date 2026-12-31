import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveTracks, audiusTrack, bestSource, commonsVideo, loadAlbum, loadCatalog, musicVideoMatch, recordingIdentity } from '../src/catalog.js';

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
    { access: { stream: false } }, { id: '../escape' }, { is_streamable: false }, { is_download_only: true },
    { title: 'Jazz (Club Remix)' }, { remix_of: { tracks: [{ id: '1' }] } }]) {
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

test('combina fuentes, conserva álbumes asociados y cancela búsquedas obsoletas', async (t) => {
  const controller = new AbortController();
  const mocked = t.mock.method(globalThis, 'fetch', async (url, options) => {
    const target = new URL(url);
    assert.equal(options.signal.aborted, false);
    if (target.hostname === 'archive.org') {
      return Response.json({ response: { docs: [{ identifier: 'jazz-1', title: 'Jazz en Vivo', licenseurl: 'https://creativecommons.org/licenses/by/4.0/' }] } });
    }
    if (target.hostname === 'itunes.apple.com') return Response.json({ results: [] });
    assert.equal(target.searchParams.get('query'), 'Jazz en vivo');
    return Response.json({ data: [{ ...track, album_backlink: { playlist_id: 123, playlist_name: 'En Vivo' } }] });
  });
  const first = await loadCatalog('music', ' Jazz   en vivo ', controller.signal);
  const second = await loadCatalog('music', 'jazz en vivo', controller.signal);
  assert.equal(mocked.mock.callCount(), 3);
  assert.equal(first.items[0].id, second.items[0].id);
  assert.deepEqual(first.albums.map(({ id }) => id), ['archive:jazz-1', 'audius:123']);
  controller.abort();
  await assert.rejects(loadCatalog('music', 'jazz en vivo', controller.signal), { name: 'AbortError' });
});

test('un catálogo caído conserva los resultados disponibles del otro', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => new URL(url).hostname === 'archive.org'
    ? new Response('', { status: 503 }) : Response.json({ data: [track] }));
  const result = await loadCatalog('music', 'Grupo Jazz en vivo');
  assert.equal(result.items[0].id, 'music:ABC');
  assert.equal(result.partial, true);
});

test('un álbum de Audius contiene todas las pistas públicas que devuelve su API', async (t) => {
  const album = { id: 'audius:321', count: 3 };
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(new URL(url).pathname, '/v1/playlists/321/tracks');
    return Response.json({ data: [track, { ...track, id: 'DEF', is_streamable: false }, { ...track, id: 'GHI' }] });
  });
  const result = await loadAlbum(album);
  assert.deepEqual(result.tracks.map(({ id }) => id), ['music:ABC', 'music:GHI']);
  assert.equal(result.count, 3);
});

test('Archive conserva el orden, filtra archivos privados y exige una licencia abierta', () => {
  const album = { id: 'archive:abc', artist: 'Grupo' };
  const data = {
    metadata: { licenseurl: 'https://creativecommons.org/publicdomain/mark/1.0/' },
    files: [
      { name: '2 Jazz.mp3', size: '120', track: '02' },
      { name: '1 Jazz.mp3', size: '100', track: '01' },
      { name: '1 Jazz-derived.mp3', size: '90', source: 'derivative', original: '1 Jazz.mp3' },
      { name: 'demo.mp3', size: '80', private: 'true' },
    ],
  };
  const tracks = archiveTracks(album, data);
  assert.deepEqual(tracks.map(({ title }) => title), ['1 Jazz', '2 Jazz']);
  assert.equal(tracks[0].download.url, 'https://archive.org/download/abc/1%20Jazz.mp3');
  assert.equal(archiveTracks(album, { ...data, metadata: { licenseurl: 'https://creativecommons.org.example.com/licenses/by/4.0/' } }).length, 0);
});

test('un video asociado requiere que coincidan el título y el artista', () => {
  const track = { title: 'Canción del Río', artist: 'Dúo Sur' };
  const expected = { title: 'Duo Sur - Cancion del Rio (Video oficial)', artist: 'Otro' };
  const wrong = { title: 'Cancion del Rio', artist: 'Duo Norte' };
  assert.equal(musicVideoMatch(track, [wrong, expected]), expected);
  assert.equal(musicVideoMatch(track, [wrong]), null);
});

test('la búsqueda de videos filtra resultados que no son musicales si falla la categoría', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const target = new URL(url);
    if (target.hostname === 'archive.org') return Response.json({ response: { docs: [] } });
    if (target.hostname === 'itunes.apple.com') return Response.json({ results: [] });
    const term = target.searchParams.get('gsrsearch');
    if (term.includes('deepcategory:Music_videos')) return Response.json({ error: { code: 'unavailable' } });
    return Response.json({ query: { pages: [
      { ...video, title: 'File:Vista general.webm' },
      { ...video, pageid: 23, title: 'File:Concierto de Jazz.webm' },
    ] } });
  });
  const result = await loadCatalog('video', 'Jazz');
  assert.deepEqual(result.items.map(({ id }) => id), ['video:23']);
});

const official = {
  kind: 'song', trackId: 421, trackName: 'Loba', artistName: 'Shakira',
  collectionName: 'She Wolf', trackViewUrl: 'https://music.apple.com/us/album/loba/8?i=421',
  collectionViewUrl: 'https://music.apple.com/us/album/she-wolf/8',
};

test('una grabación declarada en otro catálogo no aparece como enlace ni como versión sustituta', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const host = new URL(url).hostname;
    if (host === 'itunes.apple.com') return Response.json({ results: [
      { ...official, trackId: 422, trackName: 'Loba (Remix)' }, official,
      { ...official, trackId: 423, trackName: 'Hips Don’t Lie' },
    ] });
    if (host === 'archive.org') return Response.json({ response: { docs: [] } });
    return Response.json({ data: [
      { ...track, title: 'Shakira - Loba', user: { name: 'Otra persona', is_verified: true } },
      { ...track, id: 'C', title: 'Loba', user: { name: 'Shakira' } },
      { ...track, id: 'D', title: 'Loba (Cover)', user: { name: 'Shakira', is_verified: true } },
      { ...track, id: 'E', title: 'Shakira Loba me inspira', user: { name: 'Alguien más', is_verified: true } },
    ] });
  });
  const catalog = await loadCatalog('music', 'Shaquira loba');
  assert.deepEqual(catalog.items, []);
  assert.deepEqual(catalog.albums, []);
  assert.equal('originals' in catalog, false);
  assert.deepEqual(recordingIdentity(official), { title: 'Loba', artist: 'Shakira' });
});

test('una búsqueda de artista corrige el nombre e impide resultados por título, género o cuentas que lo imitan', async (t) => {
  const band = 'Los Bukis';
  const verified = { ...track, id: 'O', title: 'Tu Cárcel', user: { name: band, is_verified: true } };
  const fake = { ...verified, id: 'X', title: 'Mentira', user: { name: band, is_verified: false } };
  const other = { ...verified, id: 'Y', title: 'Los Bukis inspiran', user: { name: 'Otro grupo', is_verified: true } };
  const allRequests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const target = new URL(url);
    if (target.hostname === 'itunes.apple.com') return Response.json({ results: [
      { ...official, trackName: 'Tu Cárcel', artistName: band },
    ] });
    if (target.hostname === 'archive.org') return Response.json({ response: { docs: [] } });
    allRequests.push(target.searchParams.get('query'));
    return Response.json({ data: [fake, other, verified] });
  });
  const catalog = await loadCatalog('music', 'Los Buquis', undefined, { artistOnly: true });
  assert.equal(catalog.artist, band);
  assert.deepEqual(catalog.items.map(({ id }) => id), ['music:O']);
  assert.deepEqual(allRequests, ['Los Buquis', band]);
});

test('un álbum abierto desde la búsqueda por artista conserva el filtro en sus pistas', async (t) => {
  const album = { id: 'audius:987', artistFilter: 'Grupo' };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: [
    { ...track, title: 'Fiesta' }, { ...track, id: 'OTHER', user: { name: 'Otro artista' } },
  ] }));
  const result = await loadAlbum(album);
  assert.deepEqual(result.tracks.map(({ id }) => id), ['music:ABC']);
  assert.equal(result.count, 2);
});

test('la búsqueda por artista de video rechaza coincidencias solo en el título', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { hostname } = new URL(url);
    if (hostname === 'itunes.apple.com') return Response.json({ results: [
      { ...official, trackName: 'Tu Cárcel', artistName: 'Los Bukis' },
    ] });
    const right = { ...video, pageid: 2, title: 'File:Tu Cárcel.webm',
      videoinfo: [{ ...video.videoinfo[0], extmetadata: { Artist: { value: 'Los Bukis' } } }] };
    return Response.json({ query: { pages: [{ ...video, title: 'File:Los Bukis en un título.webm' }, right] } });
  });
  const result = await loadCatalog('video', 'Los Bukis', undefined, { artistOnly: true });
  assert.deepEqual(result.items.map(({ id }) => id), ['video:2']);
  assert.equal(result.albums.length, 0);
});

test('al corregir un artista da prioridad al catálogo de referencia sobre créditos que solo se le parecen', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { hostname } = new URL(url);
    if (hostname === 'itunes.apple.com') return Response.json({ results: [
      { ...official, trackName: 'Enter Sandman', artistName: 'Metallica' },
    ] });
    if (hostname === 'archive.org') {
      assert.equal(new URL(url).pathname, '/advancedsearch.php');
      return Response.json({ response: { docs: [{
        identifier: 'concert-copy', title: 'Concierto de Metallica', creator: 'Metallica',
        licenseurl: 'https://creativecommons.org/licenses/by/4.0/', collection: ['opensource_audio'],
      }] } });
    }
    return Response.json({ data: [{ ...track, title: 'Otra canción', user: { name: 'Metaliki', is_verified: true } }] });
  });
  const result = await loadCatalog('music', 'Metalika');
  assert.equal(result.artist, 'Metallica');
  assert.deepEqual(result.items, []);
  assert.deepEqual(result.albums, []);
});
