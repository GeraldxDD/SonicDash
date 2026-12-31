const APP_NAME = 'SonicDash';
const AUDIUS = 'https://api.audius.co/v1';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const YOUTUBE = 'https://www.googleapis.com/youtube/v3/search';

export const TABS = {
  music: { label: 'Música', provider: 'Audius' },
  video: { label: 'Videos', provider: 'Wikimedia Commons' },
  youtube: { label: 'YouTube', provider: 'YouTube' },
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
  const response = await fetch(url, { signal, credentials: 'omit' });
  if (response.status === 429) throw new Error('El servicio recibió demasiadas solicitudes. Intenta en unos minutos.');
  if (response.status === 403) throw new Error('El servicio rechazó la solicitud. Si usas YouTube, revisa tu clave y tu cuota.');
  if (!response.ok) throw new Error('El servicio no está disponible por ahora.');
  const data = await response.json();
  if (data.error) throw new Error('El servicio no pudo completar la búsqueda.');
  return data;
}

export function audiusTrack(track) {
  if (!/^[\w-]+$/.test(track?.id ?? '') || track.is_streamable !== true ||
      track.is_available === false || track.is_unlisted || track.is_scheduled_release ||
      track.stream_conditions || track.access?.stream === false) return null;
  return {
    id: 'music:' + track.id,
    kind: 'audio',
    provider: 'Audius',
    title: track.title,
    artist: track.user?.name || 'Artista de Audius',
    image: httpsUrl(track.artwork?.['480x480'] || track.artwork?.['150x150']),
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

function youtubeVideo(row) {
  const id = row.id?.videoId;
  if (!/^[\w-]{11}$/.test(id ?? '')) return null;
  return {
    id: 'youtube:' + id,
    embedId: id,
    kind: 'youtube',
    provider: 'YouTube',
    title: plainText(row.snippet.title),
    artist: plainText(row.snippet.channelTitle),
    image: httpsUrl(row.snippet.thumbnails?.medium?.url, 'i.ytimg.com'),
    year: row.snippet.publishedAt?.slice(0, 4),
    link: 'https://www.youtube.com/watch?v=' + id,
  };
}

const cache = new Map();
export async function loadCatalog(tab, query, youtubeKey, signal) {
  const term = query.trim().replace(/\s+/g, ' ');
  if (tab === 'youtube' && (!youtubeKey || !term)) return [];
  // YouTube results are kept only in the current view; changing the key forces a new search.
  const key = tab + ':' + term.toLowerCase();
  if (tab !== 'youtube') {
    const cached = cache.get(key);
    if (cached && cached.expiry > Date.now()) return cached.items;
  }

  let items;
  if (tab === 'music') {
    const params = { app_name: APP_NAME, limit: 24 };
    if (term) params.query = term;
    const result = await json(serviceUrl(AUDIUS + '/tracks/' + (term ? 'search' : 'trending'), params), signal);
    items = (result.data || []).map(audiusTrack).filter(Boolean);
  } else if (tab === 'video') {
    const params = {
      action: 'query', format: 'json', formatversion: '2', origin: '*',
      prop: 'videoinfo', viprop: 'url|derivatives|extmetadata', viurlwidth: '480',
      ...(term
        ? { generator: 'search', gsrnamespace: '6', gsrlimit: '35', gsrsearch: 'filetype:video ' + term }
        : { generator: 'categorymembers', gcmtitle: 'Category:Music_videos', gcmtype: 'file', gcmlimit: '24' }),
    };
    const result = await json(serviceUrl(COMMONS, params), signal);
    items = (result.query?.pages || []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map(commonsVideo).filter(Boolean);
  } else {
    const result = await json(serviceUrl(YOUTUBE, {
      part: 'snippet', type: 'video', videoCategoryId: '10', videoEmbeddable: 'true',
      q: term, maxResults: '18', key: youtubeKey,
    }), signal);
    items = (result.items || []).map(youtubeVideo).filter(Boolean);
  }

  if (tab !== 'youtube') {
    if (cache.size >= 40) cache.delete(cache.keys().next().value);
    cache.set(key, { expiry: Date.now() + 300_000, items });
  }
  return items;
}
