import assert from 'node:assert/strict';
import test from 'node:test';
import { nextTrack, rememberPlay, smartSelection } from '../src/preferences.js';
import { matchesSearch, rankRelevant, uniqueRecordings } from '../src/matching.js';
import { fallbackRendition, listenedThreshold, recoveryStep } from '../src/recovery.js';

const track = (id, title, artist = 'Grupo') => ({ id, kind: 'audio', title, artist, sources: [{ id: 'src' }] });

test('aprende después de una búsqueda, cuenta repeticiones manuales y no aprende de búsquedas, videos ni remixes', () => {
  const a = track('a', 'Fiesta');
  const b = track('b', 'Noche');
  let history = rememberPlay([], a, '  Fiésta  ');
  history = rememberPlay(history, a, '');
  history = rememberPlay(history, b, 'noche');
  history = rememberPlay(history, track('c', 'Otro'), '');
  history = rememberPlay(history, { ...a, id: 'local:blob' }, 'local');
  history = rememberPlay(history, { ...a, kind: 'video' }, 'fiesta');
  history = rememberPlay(history, track('r', 'Fiesta (Remix)'), 'fiesta');
  assert.equal(history.length, 2);
  assert.equal(history.find((entry) => entry.track.id === a.id).query, 'fiesta');
  assert.deepEqual(smartSelection(history).map(({ id }) => id), ['a']);
});

test('la cola no repite canciones en una sesión y respeta el orden de un álbum cuando se pide', () => {
  const a = track('a', 'Fiesta');
  const b = track('b', 'Noche');
  const c = track('c', 'Mediodía');
  const history = [{ track: b, plays: 4, query: 'noche' }];
  assert.equal(nextTrack([a, c], history, a.id, new Set([a.id])).id, b.id);
  assert.equal(nextTrack([a, c], history, b.id, new Set([a.id, b.id])).id, c.id);
  assert.equal(nextTrack([a, c], history, a.id, new Set([a.id]), false).id, c.id);
  assert.equal(nextTrack([a, c], history, c.id, new Set([a.id, b.id, c.id])), undefined);
});

test('tolera acentos, letras traspuestas y errores en título y artista sin aceptar coincidencias a medias', () => {
  const original = track('o', 'Tu Cárcel', 'Los Bukis');
  const variant = track('dup', 'Tu Cárcel - Remastered 2004', 'Los Bukis');
  assert.equal(matchesSearch(original, 'los buquis tu carcel'), true);
  assert.equal(matchesSearch(track('s', 'Enter Sandman', 'Metallica'), 'metallca enter sadman'), true);
  assert.equal(matchesSearch(original, 'loquita los bukis'), false);
  assert.deepEqual(rankRelevant([track('h', 'Otro tema', 'Shakira'), track('g', 'Loba', 'Shakira')], 'shaquira loba').map(({ id }) => id), ['g']);
  assert.deepEqual(uniqueRecordings([original, variant]).map(({ id }) => id), ['o']);
});

test('la recuperación es limitada y el historial exige tiempo realmente escuchado', () => {
  const stream = 'https://example.test/audio';
  assert.deepEqual(recoveryStep(0, stream), { cors: false, refresh: false });
  assert.deepEqual(recoveryStep(1, stream), { cors: false, refresh: true });
  assert.equal(recoveryStep(2, stream), null);
  assert.equal(recoveryStep(0, 'blob:sample'), null);
  assert.equal(listenedThreshold(180), 20);
  assert.equal(listenedThreshold(10), 6);
});

test('si falla la calidad actual, elige una versión compatible del mismo video', () => {
  const current = { id: '720', height: 720, type: 'video/webm' };
  const sources = [current, { id: '480', height: 480, type: 'video/webm' },
    { id: '360', height: 360, type: 'video/mp4' }, { id: 'original' }];
  assert.equal(fallbackRendition(sources, current, () => true).id, '480');
  assert.equal(fallbackRendition(sources, current, (type) => type === 'video/mp4').id, '360');
  assert.equal(fallbackRendition([current], current, () => true), undefined);
});

test('una cola filtrada por búsqueda no introduce favoritos aprendidos de otro artista', () => {
  const one = track('1', 'Canción A', 'Grupo');
  const two = track('2', 'Canción B', 'Grupo');
  const other = track('3', 'Canción C', 'Otra banda');
  const history = [{ track: other, plays: 5, query: 'otra banda' }];
  assert.equal(nextTrack([one, two], history, one.id, new Set([one.id]), false).id, two.id);
  assert.equal(nextTrack([one, two], history, two.id, new Set([one.id, two.id]), false), undefined);
});
