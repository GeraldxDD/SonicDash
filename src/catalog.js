import {
  alternateVersion, byArtist, rankRelevant, recordingKey, recordingsForQuery,
  resolveArtist, searchKey, uniqueRecordings, withoutSubstitutions,
} from './matching.js';

export { searchKey } from './matching.js';

const APP_NAME = 'MusicDash';
const AUDIUS = 'https://api.audius.co/v1';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const ARCHIVE = 'https://archive.org';
const ITUNES = 'https://itunes.apple.com/search';
const ARCHIVE_COLLECTIONS = new Set(['78rpm', 'great78project', 'georgeblood', 'netlabels', 'etree']);

export const TABS = {
  music: { label: 'Música', provider: 'Audius · Internet Archive' },
  video: { label: 'Videos', provider: 'Wikimedia Commons' },
  favorites: { label: 'Favoritos' },
};

export function httpsUrl(value, hostname) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (!hostname || url.hostname === hostname) ? url.href : '';
  } catch {
    return '';
  }
}

function serviceUrl(base, params) {
  return `${base}?${new URLSearchParams(params)}`;
}

async function json(url, signal) {
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal.reason);
  signal?.throwIfAborted();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error('La fuente tardó demasiado en responder.')), 8_000);
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
    if (response.status === 429) throw new Error('El servicio recibió demasiadas solicitudes. Intenta en unos minutos.');
    if (!response.ok) throw new Error('El servicio no está disponible por ahora.');
    const data = await response.json();
    if (data.error) throw new Error('El servicio no pudo completar la búsqueda.');
    return data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export function audiusTrack(track, includeVariants = false) {
  if (!/^[\w-]+$/.test(track?.id ?? '') || track.is_streamable !== true ||
      track.is_available === false || track.is_unlisted || track.is_scheduled_release ||
      track.stream_conditions || track.access?.stream === false || track.is_download_only ||
      (!includeVariants && (track.remix_of?.tracks?.length || alternateVersion(track.title)))) return null;
  return {
    id: 'music:' + track.id,
    kind: 'audio',
    provider: 'Audius',
    title: track.title || "Pista sin título",
    genre: track.genre,
    verified: track.user?.is_verified === true,
    artist: track.user?.name || 'Artista de Audius',
    image: httpsUrl(track.artwork?.['480x480'] || track.artwork?.['150x150']),
    album: track.album_backlink && audiusAlbum(track.album_backlink, track.user?.name),
    year: /^\d{4}/.exec(track.release_date || track.created_at || '')?.[0],
    duration: track.duration,
    link: track.permalink?.startsWith('/') ? httpsUrl('https://audius.co' + track.permalink, 'audius.co') : '',
    sources: [{ id: 'original', label: 'Audio', url: serviceUrl(`${AUDIUS}/tracks/${track.id}/stream`, { app_name: APP_NAME }) }],
  };
}

function plainText(markup) {
  if (!markup) return '';
  if (typeof document === 'undefined') return markup.replace(/<[^>]*>/g, '').trim();
  const template = document.createElement('template');
  template.innerHTML = markup;
  return template.content.textContent.trim();
}

export function commonsVideo(page) {
  const info = page?.videoinfo?.[0];
  const original = httpsUrl(info?.url, 'upload.wikimedia.org');
  if (!original || !/\.(webm|og[gv]|mp4|mpg|mpeg|mov)$/i.test(new URL(original).pathname)) return null;
  const sizes = new Map();
  for (const derivative of info.derivatives || []) {
    const url = httpsUrl(derivative.src, 'upload.wikimedia.org');
    if (!url || !/^video\/(webm|mp4)\b/.test(derivative.type) ||
        !Number.isInteger(derivative.height) || derivative.height < 1) continue;
    if (!sizes.has(derivative.height) || derivative.type.startsWith('video/mp4')) {
      sizes.set(derivative.height, { url, type: derivative.type });
    }
  }
  const sources = [...sizes].sort(([a], [b]) => a - b).map(([height, source]) => ({
    ...source, id: String(height), height, label: `${height}p${height >= 720 ? ' · HD' : ''}`,
  }));
  return {
    id: 'video:' + page.pageid,
    kind: 'video',
    provider: 'Wikimedia Commons',
    title: page.title.replace(/^File:/, '').replace(/\.[^.]+$/, ''),
    artist: plainText(info.extmetadata?.Artist?.value) || 'Wikimedia Commons',
    license: plainText(info.extmetadata?.LicenseShortName?.value),
    download: { url: original, extension: new URL(original).pathname.split('.').at(-1).toLowerCase() },
    image: httpsUrl(info.thumburl, 'thumb.wikimedia.org') || httpsUrl(info.thumburl, 'upload.wikimedia.org'),
    link: httpsUrl(info.descriptionurl, 'commons.wikimedia.org'),
    sources: [...sources, { id: 'original', label: 'Original', url: original }],
  };
}

export function bestSource(sources, canPlay, target = 720) {
  const renditions = sources.filter(({ height, type }) => height && (!type || canPlay(type)));
  return renditions.find(({ height }) => height === target) ||
    renditions.filter(({ height }) => height < target).at(-1) ||
    renditions[0] || sources.find(({ id }) => id === 'original') || sources[0];
}

function audiusAlbum(row, artist = row.user?.name) {
  const id = row.playlist_id ?? row.id;
  if (!/^[\w-]+$/.test(id ?? '') || !row.playlist_name?.trim()) return null;
  return {
    id: 'audius:' + id, provider: 'Audius', kind: 'album', title: row.playlist_name,
    artist: artist || 'Audius', image: httpsUrl(row.artwork?.['480x480']),
    count: row.track_count,
    link: row.permalink?.startsWith('/') ? httpsUrl('https://audius.co' + row.permalink, 'audius.co') : '',
  };
}

function archiveLicense(value) {
  return [value].flat().filter((entry) => typeof entry === 'string').find((entry) => {
    try {
      const url = new URL(entry);
      return /^https?:$/.test(url.protocol) && url.hostname === 'creativecommons.org' &&
        /^\/(?:licenses\/(?:by|by-sa|by-nd|by-nc|by-nc-sa|by-nc-nd)\/|publicdomain\/(?:mark|zero)\/)/.test(url.pathname);
    } catch { return false; }
  });
}

function archiveAlbum(row) {
  if (!/^[\w.-]+$/.test(row.identifier ?? '') || !archiveLicense(row.licenseurl) ||
      /\b(?:you convert|youtube rip|y2mate|ytmp3)\b/.test(searchKey(row.identifier + ' ' + row.title)) ||
      alternateVersion(row.title) || /\b(?:podcasts?|radio show|radioshow|programa de radio)\b/i.test(row.title || '')) return null;
  const id = encodeURIComponent(row.identifier);
  return {
    id: 'archive:' + row.identifier, kind: 'album', provider: 'Internet Archive',
    curated: [row.collection].flat().some((collection) => ARCHIVE_COLLECTIONS.has(collection)),
    title: String(row.title || row.identifier), artist: [row.creator].flat().filter(Boolean).join(', ') || 'Internet Archive',
    image: ARCHIVE + '/services/img/' + id, link: ARCHIVE + '/details/' + id,
    year: /^\d{4}/.exec(row.date || row.year || '')?.[0],
  };
}

export function archiveTracks(album, data) {
  const license = archiveLicense(data?.metadata?.licenseurl);
  if (!license || data.is_dark) return [];
  const files = (data.files || []).filter((file) =>
    typeof file.name === 'string' && /\.mp3$/i.test(file.name) && Number(file.size) > 0 &&
    !file.name.split('/').some((segment) => !segment || segment === '.' || segment === '..') &&
    file.private !== true && file.private !== 'true');
  const originals = new Set(files.map((file) => file.name));
  return files.filter((file) => !(file.source === 'derivative' && originals.has(file.original)))
    .sort((a, b) => (parseInt(a.track, 10) || Infinity) - (parseInt(b.track, 10) || Infinity) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((file) => {
      const path = file.name.split('/').map(encodeURIComponent).join('/');
      const url = ARCHIVE + '/download/' + encodeURIComponent(album.id.slice(8)) + '/' + path;
      return {
        ...album, id: album.id + ':' + path, kind: 'audio', album, license,
        title: file.title || file.name.split('/').at(-1).replace(/\.mp3$/i, ''),
        artist: file.creator || album.artist, duration: Number(file.length) || 0,
        sources: [{ id: 'original', label: 'Audio', url, type: 'audio/mpeg' }],
        download: { url, extension: 'mp3' },
      };
    });
}

export function rankMatches(items, query) {
  const key = searchKey(query);
  if (!key) return items;
  const score = (item) => {
    const title = searchKey(item.title);
    const artist = searchKey(item.artist);
    const both = title + ' ' + artist;
    return (title === key ? 100 : 0) + (artist === key ? 60 : 0) +
      (both.includes(key) ? 30 : 0) + key.split(' ').filter((word) => both.split(' ').includes(word)).length;
  };
  return [...items].sort((a, b) => score(b) - score(a));
}

export function musicVideoMatch(track, candidates) {
  const title = searchKey(track.title);
  const artist = searchKey(track.artist);
  if (!title || !artist || artist === 'artista de audius') return null;
  const includes = (text, term) => (' ' + text + ' ').includes(' ' + term + ' ');
  return candidates.find((video) => includes(searchKey(video.title), title) &&
    (includes(searchKey(video.title), artist) || includes(searchKey(video.artist), artist))) || null;
}

const cache = new Map();
async function cached(key, signal, read) {
  signal?.throwIfAborted();
  const hit = cache.get(key);
  if (hit && hit.expiry > Date.now()) return hit.value;
  const value = await read();
  signal?.throwIfAborted();
  if (cache.size >= 60) cache.delete(cache.keys().next().value);
  cache.set(key, { expiry: Date.now() + 300_000, value });
  return value;
}

function wikiParams() {
  return { action: 'query', format: 'json', formatversion: '2', origin: '*',
    prop: 'videoinfo', viprop: 'url|derivatives|extmetadata', viurlwidth: '480' };
}

async function searchVideos(term, signal) {
  if (term && !searchKey(term)) return [];
  const query = searchKey(term);
  return cached('video:' + query, signal, async () => {
    const read = (params) => json(serviceUrl(COMMONS, { ...wikiParams(), ...params }), signal);
    const search = (text) => read({ generator: 'search', gsrnamespace: '6', gsrlimit: '30', gsrsearch: text });
    let result;
    let fallback = false;
    if (query) {
      try {
        result = await search(query + ' deepcategory:Music_videos');
      } catch (error) {
        if (signal?.aborted) throw error;
        fallback = true;
        result = await search(query);
      }
    } else {
      result = await read({ generator: 'categorymembers', gcmtitle: 'Category:Music_videos', gcmtype: 'file', gcmlimit: '24' });
    }
    const pages = (result.query?.pages || []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const music = /\b(?:music|música|musical|concert|concierto|live performance|jazz|orchestra|orquesta|symphon|sinfon|opera|ópera)\w*/i;
    return rankMatches(pages.filter((page) => !fallback ||
      music.test(page.title + ' ' + page.videoinfo?.[0]?.extmetadata?.Categories?.value))
      .map(commonsVideo).filter(Boolean), term);
  });
}

async function searchArchive(term, signal) {
  const query = searchKey(term);
  if (!query) return [];
  return cached('archive-search:' + query, signal, async () => {
    const params = new URLSearchParams({
      q: 'mediatype:audio AND (format:"VBR MP3" OR format:MP3) AND licenseurl:https\\:\\/\\/creativecommons.org\\/* AND (' +
        query.split(' ').slice(0, 12).map((word) => '"' + word + '"').join(' AND ') + ')',
      rows: '16', output: 'json',
    });
    for (const field of ['identifier', 'title', 'creator', 'date', 'licenseurl', 'collection']) params.append('fl[]', field);
    const result = await json(ARCHIVE + '/advancedsearch.php?' + params, signal);
    return rankRelevant((result.response?.docs || []).map(archiveAlbum).filter(Boolean), term);
  });
}

async function searchAudius(term, signal) {
  const normalized = searchKey(term);
  if (term && !normalized) return [];
  return cached('music:' + normalized, signal, async () => {
    const params = { app_name: APP_NAME, limit: 50 };
    const path = term ? '/tracks/search' : '/tracks/trending';
    const result = await json(serviceUrl(AUDIUS + path, term ? { ...params, query: term } : params), signal);
    return uniqueRecordings(rankRelevant((result.data || []).map((track) => audiusTrack(track)).filter(Boolean), term));
  });
}

export function recordingIdentity(row) {
  if (row.kind !== 'song' || !row.trackName || !row.artistName || alternateVersion(row.trackName)) return null;
  // Use this service to identify the recording. Do not surface its links or preview URLs.
  return { title: row.trackName, artist: row.artistName };
}

async function searchOfficial(term, signal) {
  const normalized = searchKey(term);
  if (!normalized) return [];
  return cached('official:' + normalized, signal, async () => {
    const result = await json(serviceUrl(ITUNES, {
      term, media: 'music', entity: 'song', limit: 32,
    }), signal);
    return uniqueRecordings(rankRelevant((result.results || []).map(recordingIdentity).filter(Boolean), term));
  });
}

function unique(items) {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

export async function loadCatalog(tab, query, signal, { artistOnly = false } = {}) {
  const term = query.trim().replace(/\s+/g, ' ');
  const searchPrimary = tab === 'video' ? searchVideos : searchAudius;
  const [primary, archive, identity] = await Promise.allSettled([
    searchPrimary(term, signal),
    tab === 'music' ? searchArchive(term, signal) : [],
    searchOfficial(term, signal),
  ]);
  signal?.throwIfAborted();
  const canonical = identity.value || [];
  let items = primary.value || [];
  let archives = archive.value || [];
  let primaryError = primary.reason;
  let archiveError = archive.reason;
  const artist = term ? resolveArtist(term, canonical, [...items, ...archives], artistOnly) : null;
  if (term && artist) {
    if (searchKey(term) !== searchKey(artist.name)) {
      const [refined, refinedArchive] = await Promise.allSettled([
        searchPrimary(artist.name, signal),
        tab === 'music' ? searchArchive(artist.name, signal) : [],
      ]);
      signal?.throwIfAborted();
      if (refined.status === 'fulfilled') {
        items = unique([...items, ...refined.value]);
        primaryError = null;
      } else primaryError ||= refined.reason;
      if (refinedArchive.status === 'fulfilled') {
        archives = unique([...archives, ...refinedArchive.value]);
        archiveError = null;
      } else archiveError ||= refinedArchive.reason;
    }
    items = byArtist(items, artist.name, artist.known);
    // A community upload can have any artist in its metadata. For catalog
    // artists require a curated collection instead of accepting that label alone.
    const candidates = byArtist(archives, artist.name).filter((album) => !artist.known || album.curated).slice(0, 6)
      .map((album) => ({ ...album, artistFilter: artist.name }));
    const checked = await Promise.allSettled(candidates.map((album) => loadAlbum(album, signal)));
    signal?.throwIfAborted();
    archives = candidates.filter((_, index) => checked[index].value?.tracks.length);
    if (checked.some(({ status }) => status === 'rejected')) archiveError ||= new Error('No se pudo comprobar un álbum.');
  } else if (artistOnly && term) {
    items = [];
    archives = [];
  } else if (term) {
    const recordings = recordingsForQuery(canonical, term);
    if (recordings.length) {
      if (tab === 'video' && !items.length) {
        const [best] = recordings;
        if (searchKey(best.title) !== searchKey(term)) {
          try {
            items = await searchVideos(best.title, signal);
            primaryError = null;
          } catch (error) {
            signal?.throwIfAborted();
            primaryError ||= error;
          }
        }
      }
      items = items.filter((item) => recordings.some((recording) =>
        byArtist([item], recording.artist, true).length && (tab === 'video'
          ? musicVideoMatch(recording, [item])
          : recordingKey(item) === recordingKey(recording))));
      archives = archives.filter((album) => album.curated && recordings.some((recording) => byArtist([album], recording.artist).length));
    } else {
      items = rankRelevant(items, term);
    }
  }
  if (primaryError && !items.length && !archives.length) throw primaryError;
  return {
    items: withoutSubstitutions(items, canonical).map((item) => artist && item.album
      ? { ...item, album: { ...item.album, artistFilter: artist.name } } : item),
    artist: artist?.name || '',
    partial: Boolean(primaryError || archiveError),
    albums: rankMatches(unique([...items.map((item) => item.album).filter(Boolean), ...archives]), term)
      .map((album) => artist ? { ...album, artistFilter: artist.name } : album),
  };
}

export async function loadAlbum(album, signal) {
  return cached('album:' + album.id + ':' + searchKey(album.artistFilter), signal, async () => {
    const [provider, id] = album.id.split(':');
    if (!/^[\w.-]+$/.test(id ?? '') || !['archive', 'audius'].includes(provider)) return { tracks: [], count: 0 };
    if (provider === 'archive') {
      const data = await json(ARCHIVE + '/metadata/' + encodeURIComponent(id), signal);
      const raw = archiveTracks(album, data);
      const tracks = album.artistFilter ? byArtist(raw, album.artistFilter) : raw;
      return { tracks, count: raw.length };
    }
    const data = await json(serviceUrl(AUDIUS + '/playlists/' + id + '/tracks', { app_name: APP_NAME }), signal);
    const raw = data.data || [];
    const parsed = raw.map((track) => audiusTrack(track, true)).filter(Boolean);
    const tracks = album.artistFilter ? byArtist(parsed, album.artistFilter) : parsed;
    return { tracks, count: album.count || raw.length };
  });
}

export async function findRelated(item, signal) {
  const query = searchKey(item.title).slice(0, 100);
  if (!query) return null;
  if (item.kind === 'audio') {
    return musicVideoMatch(item, byArtist(await searchVideos(query, signal), item.artist));
  }
  const title = query.replace(/\b(official|music video|video oficial|hd|clip oficial)\b/g, '').replace(/\s+/g, ' ').trim();
  if (!title) return null;
  const tracks = await searchAudius(title, signal);
  return byArtist(tracks, item.artist).find((track) => musicVideoMatch(track, [item])) || null;
}
