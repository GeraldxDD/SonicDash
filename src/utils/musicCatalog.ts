import { isAlternateRecording, searchKey, textMatch } from './searchRelevance';
import { artistKey } from './artistReferences';
import type { VideoItem } from '../types';

export type CatalogArtist = { artistId: number; artist: string };
export type Album = CatalogArtist & { id: number; title: string; artwork: string; year: string; trackCount: number };
export type AlbumTrack = CatalogArtist & { id: number; title: string; disc: number; number: number; durationMs: number };
export type AlbumSession = { album: Album; tracks: AlbumTrack[]; index: number };
export type CatalogMatches = { artists: CatalogArtist[]; albums: Album[]; tracks: AlbumTrack[] };

type AppleEntry = {
  wrapperType?: string; kind?: string; artistId?: number; artistName?: string; collectionId?: number;
  collectionName?: string; trackCount?: number; artworkUrl100?: string; releaseDate?: string;
  trackId?: number; trackName?: string; discNumber?: number; trackNumber?: number; trackTimeMillis?: number;
};

function artist(entry: AppleEntry): CatalogArtist | undefined {
  return Number.isSafeInteger(entry.artistId) && entry.artistId! > 0 && entry.artistName
    ? { artistId: entry.artistId!, artist: entry.artistName } : undefined;
}

export function parseCatalog(entries: AppleEntry[]): CatalogMatches {
  const artists = new Map<string, CatalogArtist>();
  const albums = new Map<string, Album>();
  const tracks = new Map<number, AlbumTrack>();
  for (const entry of entries) {
    const credit = artist(entry);
    if (!credit) continue;
    const key = artistKey(credit.artist);
    if (!key) continue;
    if (!artists.has(key)) artists.set(key, credit);
    if (entry.wrapperType === 'collection' && Number.isSafeInteger(entry.collectionId) && entry.collectionName) {
      const albumKey = `${key}:${searchKey(entry.collectionName)}`;
      if (!albums.has(albumKey)) albums.set(albumKey, {
        ...credit, id: entry.collectionId!, title: entry.collectionName, artwork: entry.artworkUrl100 || '',
        year: entry.releaseDate?.slice(0, 4) || '', trackCount: entry.trackCount ?? 0,
      });
    } else if (entry.wrapperType === 'track' && entry.kind === 'song' && Number.isSafeInteger(entry.trackId) && entry.trackName) {
      tracks.set(entry.trackId!, { ...credit, id: entry.trackId!, title: entry.trackName,
        disc: entry.discNumber ?? 1, number: entry.trackNumber ?? 0, durationMs: entry.trackTimeMillis ?? 0 });
    }
  }
  return { artists: [...artists.values()], albums: [...albums.values()], tracks: [...tracks.values()] };
}

const catalogCache = new Map<string, Promise<CatalogMatches>>();
function requestCatalog(path: 'search' | 'lookup', params: Record<string, string>) {
  const query = new URLSearchParams({ country: 'ES', media: 'music', ...params });
  const key = `${path}?${query}`;
  const cached = catalogCache.get(key);
  if (cached) return cached;
  if (catalogCache.size >= 100) catalogCache.clear();
  const request = fetch(`https://itunes.apple.com/${key}`, { signal: AbortSignal.timeout(5500) })
    .then(async (response) => {
      if (!response.ok) throw new Error('Catálogo no disponible');
      const body = await response.json() as { results?: AppleEntry[] };
      return parseCatalog(body.results ?? []);
    })
    .catch((error: unknown) => { catalogCache.delete(key); throw error; });
  catalogCache.set(key, request);
  return request;
}

export async function searchMusicCatalog(query: string): Promise<CatalogMatches> {
  const term = query.trim().replace(/(^|[^\p{L}\p{N}])(?:album|álbum|disco)(?=$|[^\p{L}\p{N}])/giu, ' ').replace(/\s+/g, ' ').trim();
  if (term.length < 2) return { artists: [], albums: [], tracks: [] };
  const [albumMatches, tracks] = await Promise.all([
    requestCatalog('search', { term, entity: 'album', limit: '30' }).catch(() => undefined),
    findCatalogSongs(term).catch(() => undefined),
  ]);
  if (!albumMatches && !tracks) throw new Error('Catálogo musical no disponible');
  const allowed = (title: string) => isAlternateRecording(term) || !isAlternateRecording(title);
  const artists = new Map<string, CatalogArtist>();
  for (const match of [...(albumMatches?.artists ?? []), ...(tracks?.artists ?? [])]) {
    if (textMatch(term, match.artist) === 100) artists.set(artistKey(match.artist), match);
  }
  function rank<T extends { title: string; artist: string }>(matches: T[]) {
    return matches.filter((item) => allowed(item.title))
      .map((item) => ({ item, score: Math.max(textMatch(term, item.title), textMatch(term, item.artist),
        textMatch(term, `${item.artist} ${item.title}`)) }))
      .filter((entry) => entry.score >= 60)
      .sort((a, b) => b.score - a.score)
      .map(({ item }) => item);
  }
  return { artists: [...artists.values()], albums: rank(albumMatches?.albums ?? []).slice(0, 12),
    tracks: rank(tracks?.tracks ?? []).filter((item, i, all) =>
      i === all.findIndex((other) => artistKey(other.artist) === artistKey(item.artist) && searchKey(other.title) === searchKey(item.title)))
      .slice(0, 12) };
}

export const findCatalogSongs = (term: string) => requestCatalog('search', { term, entity: 'song', limit: '24' });

export async function listArtistAlbums(credit: CatalogArtist) {
  const result = await requestCatalog('lookup', { id: String(credit.artistId), entity: 'album', limit: '200' });
  return result.albums.filter((album) => artistKey(album.artist) === artistKey(credit.artist));
}

export async function listAlbumTracks(album: Album) {
  const result = await requestCatalog('lookup', { id: String(album.id), entity: 'song', limit: '200' });
  return result.tracks.sort((a, b) => a.disc - b.disc || a.number - b.number);
}

export function matchCatalogRecording(track: AlbumTrack, items: VideoItem[], albumTitle?: string): VideoItem | undefined {
  const title = searchKey(track.title);
  const credit = artistKey(track.artist);
  const score = (item: VideoItem) => {
    const uploadedByArtist = credit === artistKey(item.channel);
    const [headline, release] = item.title.split(/\s*[|｜]\s*/, 2);
    const split = headline.split(/\s*[-–—]\s+/);
    const creditedTitle = split.length > 1 && artistKey(split[0]) === credit;
    const exactName = searchKey(creditedTitle ? split.slice(1).join(' ') : headline);
    const name = exactName === title ? exactName : exactName
      .replace(/\b(?:official (?:music |lyric )?(?:video|audio)|(?:lyric video|video musical|video|audio|videoclip) oficial|lyrics|letra|hd|4k)\b/g, '').trim();
    const wantedVersion = isAlternateRecording(track.title);
    if ((!uploadedByArtist && !creditedTitle) || (!wantedVersion && isAlternateRecording(item.title))) return -1;
    if (name !== title) return -1;
    const expectedSec = track.durationMs / 1000;
    const durationGap = expectedSec && item.durationSec ? Math.abs(item.durationSec - expectedSec) : 0;
    if (durationGap > Math.max(36, expectedSec * 0.2)) return -1;
    const sameAlbum = albumTitle && release && searchKey(release) === searchKey(albumTitle);
    return (uploadedByArtist ? 65 : 45) + (sameAlbum ? 25 : 0) - durationGap;
  };
  const best = items.map((item) => ({ item, score: score(item) })).filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score)[0];
  return best && { ...best.item, isMusic: true };
}
