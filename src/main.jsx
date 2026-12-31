import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowUpRight, AudioLines, CloudDownload, Disc3, Film, FolderOpen, Heart,
  Headphones, ListMusic, Music2, Pause, Play, Search, SkipBack, SkipForward,
  SlidersHorizontal, Volume2, VolumeX, X, Smartphone,
} from 'lucide-react';
import { TABS, findRelated, loadAlbum, loadCatalog } from './catalog.js';
import { byArtist, matchesSearch, resolveArtist } from './matching.js';
import { apkUrl, downloadMedia, isAndroid } from './download.js';
import { SMART_KEY, nextTrack, rememberPlay, smartSelection } from './preferences.js';
import { bands, presets } from './audio.js';
import { usePlayer } from './player.js';
import './styles.css';

const icons = { music: Music2, video: Film, favorites: Heart };
const moods = ['Salsa', 'Rock', 'Electrónica', 'Hip hop', 'Jazz'];

function clock(seconds) {
  const time = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`;
}

function artworkClass(id) {
  return ((id || '').split('').reduce((value, char) => value + char.charCodeAt(0), 0) % 4) + 1;
}

function Artwork({ item, mini = false }) {
  const [broken, setBroken] = useState(false);
  const Icon = item?.kind === 'video' ? Film : Disc3;
  return <div className={`cover tint-${artworkClass(item?.id)}${mini ? ' mini' : ''}`}>
    <Icon className="cover-fallback" aria-hidden="true" />
    {item?.image && !broken && <img src={item.image} alt="" loading="lazy" decoding="async"
      referrerPolicy="no-referrer" onError={() => setBroken(true)} />}
  </div>;
}

function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function App() {
  const [tab, setTab] = useState('music');
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [artistOnly, setArtistOnly] = useState(false);
  const [request, setRequest] = useState(0);
  const [catalog, setCatalog] = useState({ loading: true, items: [], albums: [], artist: '', error: '' });
  const [favorites, setFavorites] = useState(() => {
    const saved = readLocal('sonicdash.favorites', []);
    return Array.isArray(saved) ? saved.filter((item) => (item?.kind === 'audio' || item?.kind === 'video') && item.sources?.length) : [];
  });
  const [smart, setSmart] = useState(() => {
    const saved = readLocal(SMART_KEY, {});
    return {
      enabled: saved.version !== 2 || saved.enabled !== false,
      history: Array.isArray(saved.history) ? saved.history.filter((entry) =>
        entry?.track?.id && typeof entry.query === 'string' && Number.isSafeInteger(entry.plays)) : [],
      version: 2,
    };
  });
  const [expanded, setExpanded] = useState(null);
  const [albumState, setAlbumState] = useState({ loading: false, tracks: [], count: 0, error: '' });
  const [related, setRelated] = useState({ id: '', item: null, loading: false });
  const [equalizer, setEqualizer] = useState(false);
  const [queue, setQueue] = useState([]);
  const [openVideo, setOpenVideo] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(() => new Set());
  const failedIds = useRef(new Set());
  const [downloading, setDownloading] = useState(false);
  const [musicBack, setMusicBack] = useState(null);
  const fileInput = useRef(null);
  const fileButton = useRef(null);
  const videoDialog = useRef(null);
  const albumPanel = useRef(null);
  const returnFocus = useRef(null);
  const playQuery = useRef('');
  const session = useRef({ visited: new Set(), automatic: false, personalize: false });
  const tuning = useRef(smart);
  tuning.current = smart;
  const player = usePlayer({
    onListened(item) {
      const term = playQuery.current;
      if (!session.current.automatic) {
        setSmart((state) => state.enabled ? { ...state, history: rememberPlay(state.history, item, term) } : state);
      }
    },
    onFinished(item) { continuePlaying(item); },
    onFailed(item) {
      if (!item) return;
      failedIds.current = new Set([...failedIds.current, item.id].slice(-100));
      setFailed(failedIds.current);
      if (session.current.automatic) continuePlaying(item);
    },
    onReady(item) {
      if (!failedIds.current.has(item?.id)) return;
      const remaining = new Set(failedIds.current);
      remaining.delete(item.id);
      failedIds.current = remaining;
      setFailed(remaining);
    },
  });
  const current = player.item;
  const personal = tab === 'favorites';
  const resolvedFavorite = personal && query && resolveArtist(query, [], favorites, artistOnly);
  const items = personal ? (resolvedFavorite
    ? byArtist(favorites, resolvedFavorite.name)
    : artistOnly && query ? [] : favorites.filter((item) => matchesSearch(item, query))) : catalog.items;
  const queuePosition = queue.findIndex(({ id }) => id === current?.id);

  useEffect(() => {
    if (personal) return;
    const controller = new AbortController();
    setCatalog({ loading: true, items: [], albums: [], artist: '', error: '' });
    loadCatalog(tab, query, controller.signal, { artistOnly }).then((result) => {
      if (!controller.signal.aborted) setCatalog({ ...result, loading: false, error: '' });
    }).catch((error) => {
      if (!controller.signal.aborted) {
        const message = error instanceof TypeError ? 'Comprueba tu conexión y vuelve a intentar.' : error.message;
        setCatalog({ items: [], albums: [], artist: '', loading: false, error: message });
      }
    });
    return () => controller.abort();
  }, [tab, personal, query, artistOnly, request]);

  useEffect(() => {
    if (!expanded) return;
    albumPanel.current?.focus({ preventScroll: true });
    albumPanel.current?.scrollIntoView({ block: 'start' });
    const controller = new AbortController();
    setAlbumState({ loading: true, tracks: [], count: 0, error: '' });
    loadAlbum(expanded, controller.signal).then((result) => {
      if (!controller.signal.aborted) setAlbumState({ ...result, loading: false, error: '' });
    }).catch(() => {
      if (!controller.signal.aborted) setAlbumState({ loading: false, tracks: [], count: 0, error: 'No se pudo cargar el álbum.' });
    });
    return () => controller.abort();
  }, [expanded]);

  useEffect(() => {
    if (!current || current.id.startsWith('local:') || current.audioOnly) return;
    const controller = new AbortController();
    setRelated({ id: current.id, item: null, loading: true });
    findRelated(current, controller.signal).then((item) => {
      if (!controller.signal.aborted) setRelated({ id: current.id, item, loading: false });
    }).catch(() => {
      if (!controller.signal.aborted) setRelated({ id: current.id, item: null, loading: false });
    });
    return () => controller.abort();
  }, [current]);

  useEffect(() => {
    try {
      localStorage.setItem('sonicdash.favorites', JSON.stringify(favorites));
      localStorage.setItem(SMART_KEY, JSON.stringify(smart));
    } catch {
      setStorageError('El dispositivo no pudo guardar tus preferencias para la próxima visita.');
    }
  }, [favorites, smart]);

  useEffect(() => {
    const dialog = videoDialog.current;
    if (openVideo && !dialog.open) dialog.showModal();
    if (!openVideo && dialog.open) dialog.close();
  }, [openVideo]);

  function selectTab(next) {
    if (next !== tab && (next === 'favorites' || personal)) {
      setDraft('');
      setQuery('');
      setArtistOnly(false);
    }
    setExpanded(null);
    setTab(next);
  }

  function search(term, strict = artistOnly) {
    setExpanded(null);
    setArtistOnly(strict);
    setDraft(term);
    setQuery(term.trim().replace(/\s+/g, ' '));
  }

  function selectItem(item, nextQueue = items, term = personal ? '' : query, automatic = false, ordered = false) {
    if (nextQueue) setQueue(nextQueue);
    if (!automatic) {
      session.current = {
        visited: new Set(), automatic: false,
        personalize: tab === 'music' && item.kind === 'audio' && !ordered && !query,
      };
    }
    session.current.visited.add(item.id);
    session.current.automatic = automatic;
    if (item.kind === 'video' && !openVideo) returnFocus.current = document.activeElement;
    playQuery.current = term;
    setOpenVideo(item.kind === 'video');
    setNotice('');
    player.select(item);
  }

  function nextPlayable(item) {
    if (item?.kind !== 'audio' || item.audioOnly || item.id.startsWith('local:')) return undefined;
    const state = session.current;
    return nextTrack(queue, tuning.current.history, item.id,
      new Set([...state.visited, ...failedIds.current]), tuning.current.enabled && state.personalize);
  }

  function continuePlaying(item) {
    const next = nextPlayable(item);
    if (next) selectItem(next, null, '', true);
  }

  function isFavorite(item) {
    return favorites.some(({ id }) => id === item.id);
  }

  function toggleFavorite(item) {
    setFavorites((list) => list.some(({ id }) => id === item.id)
      ? list.filter(({ id }) => id !== item.id) : [item, ...list]);
  }

  function showVideo() {
    returnFocus.current = document.activeElement;
    setOpenVideo(true);
  }

  function showAlbum(album) {
    if (!album) return;
    setAlbumState({ loading: true, tracks: [], count: 0, error: '' });
    setExpanded({ ...album });
  }

  async function saveItem(item) {
    if (!item.download || downloading) return;
    setDownloading(true);
    setNotice('Preparando descarga…');
    try { setNotice(await downloadMedia(item)); }
    catch (error) { setNotice(error?.message || 'No se pudo descargar el archivo.'); }
    finally { setDownloading(false); }
  }

  function asMusic() {
    const track = musicBack || (related.id === current.id && related.item) || {
      ...current, audioOnly: true, id: current.id + ':audio', kind: 'audio',
    };
    setMusicBack(null);
    selectItem(track, [track], '');
  }

  function asVideo() {
    if (current.audioOnly) {
      const { audioOnly, ...video } = current;
      setMusicBack(null);
      selectItem({ ...video, kind: 'video', id: video.id.replace(/:audio$/, '') }, []);
    } else if (related.id === current.id && related.item) {
      setMusicBack(current);
      selectItem(related.item, [], '');
    }
  }

  function favoriteButton(item) {
    if (!item || item.id.startsWith('local:')) return null;
    return <button type="button" className="icon heart" onClick={() => toggleFavorite(item)}
      aria-label={`Favorito: ${item.title}`} aria-pressed={isFavorite(item)}><Heart size={19} aria-hidden="true" /></button>;
  }

  function downloadButton(item) {
    if (!item?.download) return null;
    return <button type="button" className="secondary" disabled={downloading} onClick={() => saveItem(item)}>
      <CloudDownload size={17} aria-hidden="true" /> {item.kind === 'video' || item.audioOnly ? 'Descargar video' : 'Descargar música'}
    </button>;
  }

  const title = query ? `Resultados para «${query}»`
    : ({ music: 'En rotación', video: 'Videos musicales', favorites: 'Tus favoritos' })[tab];
  const audioSelected = current?.kind === 'audio';
  const videoSelected = current?.kind === 'video';

  return <>
    <a className="skip-link" href="#contenido">Saltar al contenido</a>
    <aside className="sidebar">
      <a className="brand" href="./" aria-label="Inicio de MusicDash">
        <span className="brand-icon"><Activity aria-hidden="true" /></span><span>Music<span>Dash</span></span>
      </a>
      <div className="sidebar-body">
        <span className="aside-label">BIBLIOTECA</span>
        <nav aria-label="Fuentes y favoritos">
          {Object.entries(TABS).map(([id, { label }]) => {
            const Icon = icons[id];
            return <button key={id} type="button" aria-pressed={tab === id} onClick={() => selectTab(id)}>
              <Icon size={19} aria-hidden="true" /><span>{label}</span>
            </button>;
          })}
        </nav>
        <button className="file-button" type="button" ref={fileButton} onClick={() => fileInput.current.click()}>
          <FolderOpen size={19} aria-hidden="true" /> Abrir archivo
        </button>
      </div>
      <div className="sidebar-note"><Headphones size={18} aria-hidden="true" /><span>Tu música, a tu ritmo.</span></div>
    </aside>

    <div className="content">
      <header className="topbar">
        <form role="search" className="search" onSubmit={(event) => {
          event.preventDefault();
          search(draft);
          if (draft.trim() === query) setRequest((value) => value + 1);
        }}>
          <Search size={20} aria-hidden="true" />
          <input type="search" value={draft} maxLength={100}
            placeholder={artistOnly ? 'Nombre del artista o banda' : 'Busca una canción, artista o álbum'}
            aria-label={artistOnly ? 'Nombre del artista o banda' : 'Canción, artista o video'}
            onChange={(event) => setDraft(event.target.value)} />
          <button type="submit" className="search-button">Buscar</button>
        </form>
        {!isAndroid && <a className="primary apk" href={apkUrl}><Smartphone size={18} aria-hidden="true" /> Descargar app</a>}
      </header>
      <main id="contenido">
        <label className="artist-filter">
          <input type="checkbox" checked={artistOnly} onChange={(event) => {
            setArtistOnly(event.target.checked);
            setExpanded(null);
          }} /> Solo por artista o banda
        </label>
        {!query && tab === 'music' && <section className="hero" aria-labelledby="hero-title">
          <div className="hero-content">
            <span className="eyebrow"><span /> TU SESIÓN DE MÚSICA</span>
            <h1 id="hero-title">Que siga<br />sonando<span>.</span></h1>
            <p>Descubre nuevas pistas, encuentra tus clásicas y ponle ritmo a la noche.</p>
            <button className="primary" onClick={() => {
              const usual = smart.enabled ? smartSelection(smart.history).filter((item) => !failed.has(item.id)) : [];
              const playlist = usual.length ? usual : items;
              if (playlist[0]) selectItem(playlist[0], playlist);
            }} disabled={!items.length && !(smart.enabled && smartSelection(smart.history).length)}><Play size={17} fill="currentColor" aria-hidden="true" /> Reproducir selección</button>
          </div>
          <div className="hero-art" aria-hidden="true"><div className="vinyl"><div className="vinyl-label"><Activity /></div></div></div>
        </section>}

        {tab === 'music' && <div className="tags" aria-label="Géneros sugeridos">
          {moods.map((mood) => <button type="button" key={mood} aria-pressed={query === mood} onClick={() => search(query === mood ? '' : mood, false)}>{mood}</button>)}
        </div>}

        <section className="collection" aria-labelledby="collection-title">
          <div className="section-heading">
            <div><span className="aside-label">{!personal && query && catalog.artist ? 'Artista: ' + catalog.artist : TABS[tab]?.provider || 'BIBLIOTECA'}</span>
              <h2 id="collection-title">{title}</h2></div>
            {query && <button className="secondary" onClick={() => search('')}><X size={16} aria-hidden="true" /> Limpiar</button>}
          </div>
          {storageError && <p role="status">{storageError}</p>}
          {!personal && catalog.loading ? <div className="notice" role="status">Buscando música y videos…</div>
            : !personal && catalog.error ? <div className="notice" role="status">
              <p>{catalog.error}</p><button className="secondary" onClick={() => setRequest((value) => value + 1)}>Reintentar</button>
            </div>
            : items.length ? <ul className="grid">
              {items.map((item) => <li className="card" key={item.id}>
                <button className="track" type="button" onClick={() => selectItem(item)} aria-label={`${failed.has(item.id) ? 'Reintentar' : 'Reproducir'} ${item.title}`}>
                  <div className="cover-frame"><Artwork item={item} />
                    <span className="play-badge"><Play size={21} fill="currentColor" aria-hidden="true" /></span>
                  </div>
                  <span className="track-title" title={item.title}>{item.title}</span>
                  <span className="track-artist" title={item.artist}>{item.artist}</span>
                </button>
                <div className="card-meta">
                  <span>{failed.has(item.id) ? 'No disponible ahora' : [item.year, item.duration ? clock(item.duration) : '', tab === 'favorites' ? item.provider : ''].filter(Boolean).join(' · ') || (item.kind === 'audio' ? 'Pista' : 'Video')}</span>
                  {favoriteButton(item)}
                </div>
              </li>)}
            </ul> : <div className="notice" role="status">
              {tab === 'favorites' ? (query ? 'No hay favoritos que coincidan.' : 'Toca el corazón de una pista o video para guardarlo aquí.')
                : query ? (catalog.albums.length ? 'Explora los álbumes disponibles abajo.'
                  : catalog.artist ? `No hay grabaciones de ${catalog.artist} para reproducir aquí.`
                    : 'No encontramos grabaciones que coincidan y estén disponibles para reproducir aquí.')
                : 'No hay contenido disponible en esta fuente.'}
            </div>}
          {!personal && catalog.partial && <p className="hint" role="status">Una fuente no respondió. Se muestran los resultados disponibles.</p>}
        </section>

        {!personal && catalog.albums.length > 0 && <section className="collection" aria-labelledby="albums-title">
          <div className="section-heading"><h2 id="albums-title">Álbumes</h2></div>
          <ul className="grid">{catalog.albums.map((album) => <li className="card" key={album.id}>
            <button className="track" onClick={() => showAlbum(album)} aria-label={`Ver canciones de ${album.title}`}>
              <Artwork item={album} />
              <span className="track-title">{album.title}</span>
              <span className="track-artist">{album.artist} · {album.provider}</span>
            </button>
          </li>)}</ul>
        </section>}
        {expanded && <section className="album-panel" ref={albumPanel} tabIndex={-1} aria-labelledby="album-title">
          <div className="section-heading">
            <div><span className="aside-label">{expanded.provider}</span><h2 id="album-title">{expanded.title}</h2></div>
            <button className="icon" onClick={() => setExpanded(null)} aria-label="Cerrar álbum"><X aria-hidden="true" /></button>
          </div>
          {albumState.loading ? <p role="status">Cargando canciones…</p> :
            albumState.error ? <p role="status">{albumState.error}</p> :
              albumState.tracks.length ? <>
                <p>{albumState.tracks.length} de {albumState.count} pistas disponibles</p>
                <button className="primary album-play" onClick={() => selectItem(albumState.tracks[0], albumState.tracks, query, false, true)}>
                  <Play size={17} aria-hidden="true" /> Reproducir álbum
                </button>
                <ol className="album-tracks">{albumState.tracks.map((track) => <li key={track.id}>
                  <button className="track-line" onClick={() => selectItem(track, albumState.tracks, query, false, true)}><Play size={14} aria-hidden="true" />{track.title}</button>
                  {favoriteButton(track)}
                </li>)}</ol>
              </> : <p>Este álbum no tiene pistas reproducibles en MusicDash.</p>}
          {expanded.link && <a className="secondary" href={expanded.link} target="_blank" rel="noopener noreferrer">Ver álbum en la fuente <ArrowUpRight size={15} aria-hidden="true" /></a>}
        </section>}
      </main>
    </div>

    <input hidden type="file" accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.opus,.flac,.mp4,.webm"
      ref={fileInput} onChange={(event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        returnFocus.current = fileButton.current;
        playQuery.current = '';
        setMusicBack(null);
        session.current = { visited: new Set(), automatic: false, personalize: false };
        setQueue([]);
        setOpenVideo(file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name));
        player.openFile(file);
        event.target.value = '';
      }} />

    <dialog className="video-dialog" aria-labelledby="video-title" ref={videoDialog} onClose={() => {
      setOpenVideo(false);
      if (videoSelected) player.pause();
      returnFocus.current?.focus();
    }}>
      <div className="video-head">
        <div><span className="aside-label">{current?.provider}</span><h2 id="video-title">{current?.title}</h2></div>
        <button className="icon" onClick={() => setOpenVideo(false)} aria-label="Cerrar video"><X aria-hidden="true" /></button>
      </div>
      {videoSelected && <video key={player.mediaKey} {...player.mediaProps} controls playsInline poster={current.image || undefined}>
        Tu navegador no puede reproducir este video.
      </video>}
      <div className="video-details">
        <div>{current?.artist}{current?.license && <span> · {current.license}</span>}</div>
        {player.sources?.length > 1 && <label className="quality">Calidad
          <select value={player.source?.id} onChange={(event) => player.changeSource(event.target.value)}>
            {player.sources.map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}
          </select>
        </label>}
        {current?.link && <a className="secondary" href={current.link} target="_blank" rel="noopener noreferrer">
          Ver fuente y licencia <ArrowUpRight size={15} aria-hidden="true" />
        </a>}
      </div>
      {videoSelected && <div className="media-actions">
        <button className="secondary" onClick={asMusic}><Music2 size={16} aria-hidden="true" /> Música</button>
        {favoriteButton(current)}{downloadButton(current)}
        {related.id === current.id && related.item?.album && <button className="secondary" onClick={() => {
          player.pause(); setOpenVideo(false); showAlbum(related.item.album);
        }}>Ver álbum</button>}
      </div>}
      {notice && openVideo && <p className="hint" role="status">{notice}</p>}
      {videoSelected && <div className="video-audio"><MixerControls player={player} /></div>}
      {player.error && openVideo && <div className="player-error">
        <p role="status">{player.error}</p>
        {failed.has(current?.id) && <button type="button" className="secondary" onClick={player.retry}>Reintentar video</button>}
      </div>}
    </dialog>

    <footer className="player" aria-label="Reproductor">
      {audioSelected && (current.audioOnly
        ? <video hidden key={player.mediaKey} {...player.mediaProps} playsInline />
        : <audio key={player.mediaKey} {...player.mediaProps} />)}
      {equalizer && <section className="equalizer" aria-label="Ecualizador">
        <div className="eq-title"><strong><AudioLines size={18} aria-hidden="true" /> Ecualizador</strong>
          <button className="icon" onClick={() => setEqualizer(false)} aria-label="Cerrar ecualizador"><X size={18} aria-hidden="true" /></button></div>
        <MixerControls player={player} />
        <details className="listening-settings">
          <summary>Historial de escucha</summary>
          <p className="hint">Se queda en este dispositivo y ayuda a elegir qué canción sigue.</p>
          <label><input type="checkbox" checked={smart.enabled} onChange={(event) => {
            const enabled = event.target.checked;
            setSmart((state) => ({ ...state, enabled }));
          }} /> Usar mis escuchas</label>
          <button type="button" className="secondary" disabled={!smart.history.length}
            onClick={() => setSmart((state) => ({ ...state, history: [] }))}>Borrar historial</button>
        </details>
      </section>}
      <div className="now-playing">
        <Artwork item={current} mini key={current?.id || 'idle'} />
        <div><strong title={current?.title}>{current?.title || 'Nada en reproducción'}</strong>
          <span>{current?.artist || 'Elige algo para escuchar'}</span>
          {audioSelected && current.link && <a href={current.link} target="_blank" rel="noopener noreferrer">Créditos: {current.provider} <ArrowUpRight size={12} aria-hidden="true" /></a>}
        </div>
      </div>
      <div className="transport">
        <div className="transport-buttons">
          <button className="icon" aria-label="Anterior" disabled={queuePosition <= 0}
            onClick={() => selectItem(queue[queuePosition - 1], null, '', false, !session.current.personalize)}><SkipBack size={18} aria-hidden="true" /></button>
          <button className="transport-play" aria-label={audioSelected ? (player.playing ? 'Pausar' : 'Reproducir') : 'Abrir video'}
            disabled={!current} onClick={audioSelected ? player.togglePlayback : showVideo}>
            {audioSelected && player.playing ? <Pause size={19} fill="currentColor" aria-hidden="true" /> : <Play size={19} fill="currentColor" aria-hidden="true" />}
          </button>
          <button className="icon" aria-label="Siguiente" disabled={!nextPlayable(current)}
            onClick={() => continuePlaying(current)}><SkipForward size={18} aria-hidden="true" /></button>
        </div>
        <div className="progress">
          <span>{clock(player.time)}</span><input aria-label="Posición" type="range" min="0" max={player.duration || 1} step="0.1"
            value={player.time} disabled={!audioSelected || !player.duration} onChange={(e) => player.seek(Number(e.target.value))} />
          <span>{clock(player.duration)}</span>
        </div>
      </div>
      <div className="footer-action">
        <button className="secondary" aria-pressed={equalizer} aria-label="Volumen y ecualizador" onClick={() => setEqualizer(!equalizer)}>
          <SlidersHorizontal size={18} aria-hidden="true" /> <span>{player.volume}%</span>
        </button>
        <ListMusic size={18} className="queue-icon" aria-label={`${queue.length} elementos en la lista`} />
      </div>
      {audioSelected && <div className="media-actions player-actions">
        {favoriteButton(current)}
        {downloadButton(current)}
        {current.album && <button className="secondary" onClick={() => showAlbum(current.album)}>Ver álbum</button>}
        {!current.download && current.provider === 'Audius' && <small className="hint">Solo reproducción</small>}
        {current.audioOnly || (related.id === current.id && related.item) ? <button className="secondary" onClick={asVideo}>
          <Film size={16} aria-hidden="true" /> Ver video
        </button> : !current.id.startsWith('local:') && <small className="hint">{related.id !== current.id || related.loading
          ? 'Buscando video…' : 'Sin video asociado'}</small>}
        {notice && !openVideo && <small className="hint" role="status">{notice}</small>}
      </div>}
      {player.error && !openVideo && <div className="player-error">
        <p role="status">{player.error}</p>
        {failed.has(current?.id) && <button type="button" className="secondary" onClick={player.retry}>Reintentar audio</button>}
      </div>}
    </footer>
  </>;
}

function MixerControls({ player }) {
  const eqEnabled = !player.item || player.effectsAvailable;
  const max = eqEnabled ? 300 : 100;
  return <>
    <label className="volume-label">
      {player.volume ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />}
      <span>Volumen</span>
      <input aria-label="Volumen" type="range" min="0" max={max} value={Math.min(player.volume, max)}
        onChange={(e) => player.setVolume(Number(e.target.value))} />
      <strong>{Math.min(player.volume, max)}%</strong>
    </label>
    <div className="presets">
      {Object.entries(presets).map(([name, levels]) => <button type="button" key={name} disabled={!eqEnabled}
        aria-pressed={player.levels.every((gain, index) => gain === levels[index])}
        onClick={() => player.setLevels(levels)}>{name}</button>)}
    </div>
    <div className="eq-bands">
      {bands.map((frequency, index) => <label key={frequency}>
        <span>{frequency >= 1000 ? `${frequency / 1000} kHz` : `${frequency} Hz`}</span>
        <input type="range" min="-12" max="12" value={player.levels[index]} disabled={!eqEnabled}
          onChange={(e) => player.setLevels(player.levels.map((value, pos) => pos === index ? Number(e.target.value) : value))} />
        <output>{player.levels[index]} dB</output>
      </label>)}
    </div>
    {!eqEnabled && <small>Esta fuente no admite amplificación ni ecualización aquí.</small>}
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
