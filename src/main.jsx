import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowUpRight, AudioLines, Disc3, Film, FolderOpen, Heart,
  Headphones, ListMusic, Music2, Pause, Play, Search, SkipBack, SkipForward,
  SlidersHorizontal, Volume2, VolumeX, X, TvMinimal,
} from 'lucide-react';
import { TABS, loadCatalog } from './catalog.js';
import { bands, presets } from './audio.js';
import { usePlayer } from './player.js';
import './styles.css';

const icons = { music: Music2, video: Film, youtube: TvMinimal, favorites: Heart };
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

function storedFavorites() {
  try {
    const saved = JSON.parse(localStorage.getItem('sonicdash.favorites') || '[]');
    return Array.isArray(saved) ? saved : [];
  } catch { return []; }
}

function App() {
  const [tab, setTab] = useState('music');
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [request, setRequest] = useState(0);
  const [catalog, setCatalog] = useState({ loading: true, items: [], error: '' });
  const [favorites, setFavorites] = useState(storedFavorites);
  const [youtubeKey, setYoutubeKey] = useState('');
  const [keyDraft, setKeyDraft] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [equalizer, setEqualizer] = useState(false);
  const [queue, setQueue] = useState([]);
  const [openVideo, setOpenVideo] = useState(false);
  const [storageError, setStorageError] = useState('');
  const fileInput = useRef(null);
  const videoDialog = useRef(null);
  const returnFocus = useRef(null);
  const player = usePlayer();
  const current = player.item;
  const items = tab === 'favorites'
    ? favorites.filter((item) => `${item.title} ${item.artist}`.toLowerCase().includes(query.toLowerCase()))
    : catalog.items;
  const queuePosition = queue.findIndex(({ id }) => id === current?.id);

  useEffect(() => {
    if (tab === 'favorites') return;
    const controller = new AbortController();
    setCatalog({ loading: true, items: [], error: '' });
    loadCatalog(tab, query, youtubeKey, controller.signal).then((items) => {
      if (!controller.signal.aborted) setCatalog({ items, loading: false, error: '' });
    }).catch((error) => {
      if (!controller.signal.aborted) {
        const message = error instanceof TypeError ? 'Comprueba tu conexión y vuelve a intentar.' : error.message;
        setCatalog({ items: [], loading: false, error: message });
      }
    });
    return () => controller.abort();
  }, [tab, query, youtubeKey, request]);

  useEffect(() => {
    try {
      localStorage.setItem('sonicdash.favorites', JSON.stringify(favorites));
    } catch {
      setStorageError('El dispositivo no pudo guardar los favoritos para la próxima visita.');
    }
  }, [favorites]);

  useEffect(() => {
    const dialog = videoDialog.current;
    if (openVideo && !dialog.open) dialog.showModal();
    if (!openVideo && dialog.open) dialog.close();
  }, [openVideo]);

  function selectTab(next) {
    setTab(next);
    if (next === 'youtube' && !youtubeKey) setShowKey(true);
  }

  function search(term) {
    setDraft(term);
    setQuery(term.trim().replace(/\s+/g, ' '));
  }

  function selectItem(item, updateQueue = true) {
    if (updateQueue) setQueue(items);
    if (item.kind !== 'audio' && !openVideo) returnFocus.current = document.activeElement;
    setOpenVideo(item.kind !== 'audio');
    player.select(item);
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

  const title = query ? `Resultados para «${query}»`
    : ({ music: 'En rotación', video: 'Videos para explorar', youtube: 'Buscar en YouTube', favorites: 'Tus favoritos' })[tab];
  const audioSelected = current?.kind === 'audio';
  const videoSelected = current?.kind === 'video';

  return <>
    <a className="skip-link" href="#contenido">Saltar al contenido</a>
    <aside className="sidebar">
      <a className="brand" href="./" aria-label="Inicio de SonicDash">
        <span className="brand-icon"><Activity aria-hidden="true" /></span><span>Sonic<span>Dash</span></span>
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
        <button className="file-button" type="button" onClick={() => fileInput.current.click()}>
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
          <input type="search" value={draft} maxLength={100} placeholder="Busca una canción, artista o video"
            aria-label="Canción, artista o video" onChange={(event) => setDraft(event.target.value)} />
          <button type="submit" className="search-button">Buscar</button>
        </form>
      </header>
      <main id="contenido">
        {!query && tab === 'music' && <section className="hero" aria-labelledby="hero-title">
          <div className="hero-content">
            <span className="eyebrow"><span /> TU SESIÓN DE MÚSICA</span>
            <h1 id="hero-title">Que siga<br />sonando<span>.</span></h1>
            <p>Descubre nuevas pistas, encuentra tus clásicas y ponle ritmo a la noche.</p>
            <button className="primary" onClick={() => {
              if (items[0]) selectItem(items[0]);
            }} disabled={!items.length}><Play size={17} fill="currentColor" aria-hidden="true" /> Reproducir selección</button>
          </div>
          <div className="hero-art" aria-hidden="true"><div className="vinyl"><div className="vinyl-label"><Activity /></div></div></div>
        </section>}

        {tab === 'music' && <div className="tags" aria-label="Géneros sugeridos">
          {moods.map((mood) => <button type="button" key={mood} aria-pressed={query === mood} onClick={() => search(query === mood ? '' : mood)}>{mood}</button>)}
        </div>}

        {tab === 'youtube' && <section className="youtube-config" aria-label="Configuración de YouTube">
          <div>
            <strong><TvMinimal size={18} aria-hidden="true" /> Fuente opcional de YouTube</strong>
            <p>El reproductor de YouTube puede mostrar anuncios y controla la calidad y el audio.</p>
          </div>
          {showKey ? <form onSubmit={(event) => {
            event.preventDefault();
            setYoutubeKey(keyDraft.trim());
            setKeyDraft('');
            setShowKey(false);
          }}>
            <label htmlFor="youtube-key">Clave personal de YouTube Data API v3</label>
            <div><input id="youtube-key" type="password" autoComplete="off" required value={keyDraft}
              onChange={(event) => setKeyDraft(event.target.value)} />
            <button className="primary" type="submit">Activar</button></div>
            <small>Se conserva solo mientras esta página esté abierta.</small>
          </form> : <button className="secondary" onClick={() => {
            setYoutubeKey('');
            setShowKey(true);
          }}>Cambiar clave</button>}
        </section>}

        <section className="collection" aria-labelledby="collection-title">
          <div className="section-heading">
            <div><span className="aside-label">{TABS[tab].provider || 'BIBLIOTECA'}</span>
              <h2 id="collection-title">{title}</h2></div>
            {query && <button className="secondary" onClick={() => search('')}><X size={16} aria-hidden="true" /> Limpiar</button>}
          </div>
          {storageError && <p role="status">{storageError}</p>}
          {tab !== 'favorites' && catalog.loading ? <div className="notice" role="status">Buscando música y videos…</div>
            : tab !== 'favorites' && catalog.error ? <div className="notice" role="status">
              <p>{catalog.error}</p><button className="secondary" onClick={() => setRequest((value) => value + 1)}>Reintentar</button>
            </div>
            : items.length ? <ul className="grid">
              {items.map((item) => <li className="card" key={item.id}>
                <button className="track" type="button" onClick={() => selectItem(item)} aria-label={`Reproducir ${item.title}`}>
                  <div className="cover-frame"><Artwork item={item} />
                    <span className="play-badge"><Play size={21} fill="currentColor" aria-hidden="true" /></span>
                  </div>
                  <span className="track-title" title={item.title}>{item.title}</span>
                  <span className="track-artist" title={item.artist}>{item.artist}</span>
                </button>
                <div className="card-meta">
                  <span>{[item.year, item.duration ? clock(item.duration) : '', tab === 'favorites' ? item.provider : ''].filter(Boolean).join(' · ') || (item.kind === 'audio' ? 'Pista' : 'Video')}</span>
                  {item.kind !== 'youtube' && <button className="icon heart" onClick={() => toggleFavorite(item)}
                    aria-label={`Favorito: ${item.title}`} aria-pressed={isFavorite(item)}><Heart size={17} aria-hidden="true" /></button>}
                </div>
              </li>)}
            </ul> : <div className="notice" role="status">
              {tab === 'youtube' && !youtubeKey ? 'Activa YouTube con tu propia clave para buscar videos.'
                : tab === 'youtube' && !query ? 'Escribe un artista o una canción en el buscador.'
                : query ? 'No encontramos resultados. Prueba con otro nombre o cambia de fuente.'
                : tab === 'favorites' ? 'Toca el corazón de una pista o video para guardarlo aquí.'
                : 'No hay contenido disponible en esta fuente.'}
            </div>}
        </section>
      </main>
    </div>

    <input hidden type="file" accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.opus,.flac,.mp4,.webm"
      ref={fileInput} onChange={(event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        returnFocus.current = document.activeElement;
        setQueue([]);
        setOpenVideo(file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name));
        player.openFile(file);
        event.target.value = '';
      }} />

    <dialog className="video-dialog" aria-labelledby="video-title" ref={videoDialog} onClose={() => {
      setOpenVideo(false);
      if (videoSelected && player.playing) player.togglePlayback();
      returnFocus.current?.focus();
    }}>
      <div className="video-head">
        <div><span className="aside-label">{current?.provider}</span><h2 id="video-title">{current?.title}</h2></div>
        <button className="icon" onClick={() => setOpenVideo(false)} aria-label="Cerrar video"><X aria-hidden="true" /></button>
      </div>
      {videoSelected && <video key={player.mediaKey} {...player.mediaProps} controls playsInline poster={current.image || undefined}>
        Tu navegador no puede reproducir este video.
      </video>}
      {openVideo && current?.kind === 'youtube' && <iframe title={current.title}
        src={`https://www.youtube.com/embed/${current.embedId}`}
        referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />}
      <div className="video-details">
        <div>{current?.artist}{current?.license && <span> · {current.license}</span>}</div>
        {player.sources?.length > 1 && <label className="quality">Calidad
          <select value={player.source?.id} onChange={(event) => player.changeSource(event.target.value)}>
            {player.sources.map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}
          </select>
        </label>}
        {current?.link && <a className="secondary" href={current.link} target="_blank" rel="noopener noreferrer">
          {current.kind === 'youtube' ? 'Abrir en YouTube' : 'Ver fuente y licencia'} <ArrowUpRight size={15} aria-hidden="true" />
        </a>}
      </div>
      {videoSelected && <div className="video-audio"><MixerControls player={player} /></div>}
      {player.error && openVideo && <p className="player-error" role="status">{player.error}</p>}
    </dialog>

    <footer className="player" aria-label="Reproductor">
      {audioSelected && <audio key={player.mediaKey} {...player.mediaProps} />}
      {equalizer && <section className="equalizer" aria-label="Ecualizador">
        <div className="eq-title"><strong><AudioLines size={18} aria-hidden="true" /> Ecualizador</strong>
          <button className="icon" onClick={() => setEqualizer(false)} aria-label="Cerrar ecualizador"><X size={18} aria-hidden="true" /></button></div>
        <MixerControls player={player} />
      </section>}
      <div className="now-playing">
        <Artwork item={current} mini key={current?.id || 'idle'} />
        <div><strong title={current?.title}>{current?.title || 'Nada en reproducción'}</strong>
          <span>{current?.artist || 'Elige algo para escuchar'}</span>
          {audioSelected && current.link && <a href={current.link} target="_blank" rel="noopener noreferrer">{current.provider} <ArrowUpRight size={12} aria-hidden="true" /></a>}
        </div>
      </div>
      <div className="transport">
        <div className="transport-buttons">
          <button className="icon" aria-label="Anterior" disabled={queuePosition <= 0}
            onClick={() => selectItem(queue[queuePosition - 1], false)}><SkipBack size={18} aria-hidden="true" /></button>
          <button className="transport-play" aria-label={audioSelected ? (player.playing ? 'Pausar' : 'Reproducir') : 'Abrir video'}
            disabled={!current} onClick={audioSelected ? player.togglePlayback : showVideo}>
            {audioSelected && player.playing ? <Pause size={19} fill="currentColor" aria-hidden="true" /> : <Play size={19} fill="currentColor" aria-hidden="true" />}
          </button>
          <button className="icon" aria-label="Siguiente" disabled={queuePosition < 0 || queuePosition >= queue.length - 1}
            onClick={() => selectItem(queue[queuePosition + 1], false)}><SkipForward size={18} aria-hidden="true" /></button>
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
      {player.error && !openVideo && <p className="player-error" role="status">{player.error}</p>}
    </footer>
  </>;
}

function MixerControls({ player }) {
  const canAdjust = player.item?.kind !== 'youtube';
  const eqEnabled = !player.item || player.effectsAvailable;
  const max = eqEnabled ? 300 : 100;
  return <>
    <label className="volume-label">
      {player.volume ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />}
      <span>Volumen</span>
      <input aria-label="Volumen" type="range" min="0" max={max} value={Math.min(player.volume, max)}
        disabled={!canAdjust} onChange={(e) => player.setVolume(Number(e.target.value))} />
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
    {!eqEnabled && <small>{canAdjust ? 'Esta fuente no admite amplificación ni ecualización aquí.' : 'Usa los controles de audio de YouTube.'}</small>}
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
