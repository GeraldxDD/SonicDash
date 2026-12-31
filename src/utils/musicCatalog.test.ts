import test from 'node:test';
import assert from 'node:assert/strict';
import type { VideoItem } from '../types';
import { listAlbumTracks, matchCatalogRecording, searchMusicCatalog } from './musicCatalog';
import { nextInArtistList } from './artistReferences';
import { probableCorrection, rankSearchVideos, searchSuggestions } from './searchRelevance';

const credit = { artistId: 555, artistName: 'Mägo de Oz' };
const itunesAlbum = { ...credit, wrapperType: 'collection', collectionId: 9001, collectionName: 'Finisterra', trackCount: 3 };
const itunesTrack = (trackId: number, trackName: string, discNumber: number, trackNumber: number) =>
  ({ ...credit, wrapperType: 'track', kind: 'song', trackId, trackName, discNumber, trackNumber, trackTimeMillis: 245000 });
const video = (id: string, title: string, channel = 'Mägo de Oz - Topic', durationSec = 245): VideoItem =>
  ({ id, title, channel, durationSec, thumbnail: '', durationText: '4:05', views: 0, viewsText: '', uploaded: '' });

test('album searches show real albums and list tracks in disc and track order', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input));
    assert.equal(url.host, 'itunes.apple.com');
    if (url.pathname === '/lookup') {
      assert.equal(url.searchParams.get('id'), '9001');
      return Response.json({ results: [itunesAlbum, itunesTrack(3, 'Finisterra', 2, 1),
        itunesTrack(2, 'Fiesta Pagana', 1, 2), itunesTrack(1, 'Satania', 1, 1)] });
    }
    assert.equal(url.searchParams.get('term'), 'magó de oz Finisterra');
    return Response.json({ results: url.searchParams.get('entity') === 'album'
      ? [{ ...itunesAlbum, collectionId: 875, collectionName: 'Finisterra DJ Remix' }, itunesAlbum, { ...itunesAlbum, collectionId: 9002 }]
      : [itunesTrack(30, 'Finisterra', 2, 1)] });
  });
  const matches = await searchMusicCatalog('magó de oz Finisterra álbum');
  assert.deepEqual(matches.albums.map((item) => item.title), ['Finisterra']);
  assert.deepEqual((await listAlbumTracks(matches.albums[0])).map((track) => track.title),
    ['Satania', 'Fiesta Pagana', 'Finisterra']);
});

test('a catalog track selects the same recording instead of a mix, cover, or another track with a similar title', () => {
  const track = { id: 2, artistId: 555, artist: 'Mägo de Oz', title: 'Fiesta Pagana', disc: 1, number: 2, durationMs: 245000 };
  const plays = [
    video('cover', 'Fiesta Pagana Cover', 'Otra banda'),
    video('remix', 'Fiesta Pagana (Remix)'),
    video('version', 'Fiesta Pagana II'),
    video('wrong-length', 'Fiesta Pagana', undefined, 440),
    video('original', 'Fiesta Pagana (Audio Oficial)'),
  ];
  assert.equal(matchCatalogRecording(track, plays)?.id, 'original');
  assert.equal(matchCatalogRecording(track, plays.slice(0, -1)), undefined);
  const released = video('label', 'Mägo de Oz - Fiesta Pagana (Audio Oficial) | FINISTERRA', 'Radial ES', 296);
  assert.equal(matchCatalogRecording({ ...track, durationMs: 295000 }, [
    video('new-version', 'Mägo de Oz- Fiesta pagana 2.0 (Videoclip oficial)', 'Mägo de Oz', 422), released,
  ], 'Finisterra')?.id, 'label');
});

test('suggestions correct nearby spellings without replacing a valid requested version', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    assert.equal(new URL(String(input)).searchParams.get('query'), 'magoo de oz');
    return Response.json(['Mägo de Oz', 'Mägo de Oz canciones', 'Mägo de Oz']);
  });
  const suggestions = await searchSuggestions('magoo de oz');
  assert.deepEqual(suggestions, ['Mägo de Oz', 'Mägo de Oz canciones']);
  assert.equal(probableCorrection('magoo de oz', suggestions), 'Mägo de Oz');
  assert.equal(probableCorrection('Mago de Oz Trio', ['Mägo de Oz', 'Mago de Oz Trio']), undefined);
  assert.equal(probableCorrection('metallcia', ['Metallica']), 'Metallica');
  assert.equal(probableCorrection('Mixtape', ['Metallica']), undefined);
  assert.equal(rankSearchVideos('Finisterra', [video('mix', 'Finisterra Remix'), video('album', 'Finisterra')])[0].id, 'album');
  assert.equal(rankSearchVideos('Finisterra Remix', [video('album', 'Finisterra'), video('mix', 'Finisterra Remix')])[0].id, 'mix');
});

test('artist playback advances in visible order, skips hidden rows and does not cycle after the last item', () => {
  const items = ['a', 'b', 'c', 'd'].map((id) => video(id, id));
  assert.equal(nextInArtistList(items, 'anchor', [])?.id, 'a');
  assert.equal(nextInArtistList(items, 'b', ['a', 'b', 'c'])?.id, 'd');
  assert.equal(nextInArtistList(items, 'd', [])?.id, undefined);
});
