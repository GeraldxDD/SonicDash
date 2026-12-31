import { useEffect, useRef, useState } from 'react';
import { bestSource } from './catalog.js';
import { createMixer, presets } from './audio.js';
import { fallbackRendition, recoveryStep, listenedThreshold } from './recovery.js';

function mediaSource(item) {
  const probe = document.createElement('video');
  return bestSource(item.sources, (type) => probe.canPlayType(type));
}

export function usePlayer({ onListened, onFinished, onFailed, onReady }) {
  const media = useRef(null);
  const listening = useRef({ counted: false, seconds: 0, last: null });
  const attempt = useRef(0);
  const triedAlternative = useRef(false);
  const timeout = useRef(null);
  const wantsPlay = useRef(false);
  const terminal = useRef(false);
  const context = useRef(null);
  const mixer = useRef(null);
  const pending = useRef(null);
  const fileUrl = useRef(null);
  const [item, setItem] = useState(null);
  const [sourceId, setSourceId] = useState(null);
  const [cors, setCors] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(100);
  const [levels, setLevels] = useState(presets.Plano);
  const [error, setError] = useState('');
  const sources = item?.sources;
  const source = sources?.find(({ id }) => id === sourceId);
  const mediaKey = source ? item.id + ':' + source.id + ':' + cors + ':' + refresh : '';
  const effectsAvailable = !!source && cors && !!(window.AudioContext || window.webkitAudioContext);

  function activateAudio() {
    if (!context.current) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      try {
        if (AudioContext) context.current = new AudioContext();
      } catch {
        // Native media volume is still available if Web Audio cannot initialize.
      }
    }
    context.current?.resume().catch(() => {});
  }

  function clearTimeoutForMedia() {
    clearTimeout(timeout.current);
    timeout.current = null;
  }

  function armTimeout(element) {
    if (!wantsPlay.current || timeout.current) return;
    timeout.current = setTimeout(() => {
      timeout.current = null;
      if (media.current === element && wantsPlay.current && !element.ended) recover(element);
    }, 15_000);
  }

  function play(element) {
    wantsPlay.current = true;
    armTimeout(element);
    element.play()?.catch((result) => {
      if (media.current !== element) return;
      if (result.name === 'NotAllowedError') {
        wantsPlay.current = false;
        clearTimeoutForMedia();
        setError('Pulsa reproducir para iniciar el audio.');
      } else if (result.name === 'NotSupportedError') {
        recover(element);
      }
    });
  }

  function recover(element) {
    if (media.current !== element || !element.getAttribute('src') || terminal.current) return;
    clearTimeoutForMedia();
    const step = recoveryStep(attempt.current, source?.url);
    const alternate = wantsPlay.current && !triedAlternative.current && source && sources?.length > 1 && attempt.current > 0
      ? fallbackRendition(sources, source, (type) => element.canPlayType(type))
      : null;
    if (alternate) {
      terminal.current = true;
      triedAlternative.current = true;
      pending.current = { time: element.currentTime || 0, play: true };
      setSourceId(alternate.id);
      setError('Probando otra calidad de este video…');
      return;
    }
    if (step && wantsPlay.current) {
      // The same failed element can dispatch both an error event and a rejected play promise.
      terminal.current = true;
      attempt.current += 1;
      pending.current = { time: element.currentTime || 0, play: true };
      setCors(step.cors);
      if (step.refresh) setRefresh((value) => value + 1);
      setError('Reconectando con la fuente…');
      return;
    }
    terminal.current = true;
    wantsPlay.current = false;
    element.pause();
    setPlaying(false);
    setError('La fuente no está disponible ahora. Puedes reintentar aquí.');
    onFailed(item);
  }

  useEffect(() => {
    const element = media.current;
    if (!element) return;
    let graph;
    if (effectsAvailable && context.current) {
      try {
        graph = createMixer(context.current, element);
      } catch {
        // Use the element's own volume if the audio graph could not connect.
      }
    }
    mixer.current = graph;
    return () => {
      graph?.destroy();
      if (mixer.current === graph) mixer.current = null;
    };
  }, [mediaKey, effectsAvailable]);

  useEffect(() => {
    const element = media.current;
    if (!element || !source?.url) return;
    terminal.current = false;
    listening.current.last = null;
    if (refresh && /^https:\/\//.test(source.url)) {
      const url = new URL(source.url);
      url.searchParams.set('_musicdash_retry', String(Date.now()));
      element.src = url.href;
    } else {
      element.src = source.url;
    }
    const start = pending.current;
    pending.current = null;
    function restoreTime() {
      if (start?.time) element.currentTime = Math.min(start.time, element.duration || start.time);
    }
    element.addEventListener('loadedmetadata', restoreTime, { once: true });
    if (start?.play) play(element);
    return () => {
      clearTimeoutForMedia();
      element.removeEventListener('loadedmetadata', restoreTime);
      element.pause();
      element.removeAttribute('src');
      element.load();
    };
  }, [source?.url, mediaKey]);

  useEffect(() => {
    const element = media.current;
    if (!element) return;
    if (mixer.current) {
      element.volume = 1;
      mixer.current.update(volume, levels);
    } else {
      element.volume = Math.min(1, volume / 100);
    }
  }, [volume, levels, mediaKey]);

  useEffect(() => () => {
    if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
    context.current?.close().catch(() => {});
  }, []);

  function select(next) {
    const element = media.current;
    if (next.id === item?.id && element) {
      if (element.error || terminal.current) {
        retry(element);
      } else {
        setError('');
        activateAudio();
        if (element.ended) {
          listening.current = { counted: false, seconds: 0, last: null };
          element.currentTime = 0;
        }
        play(element);
      }
      return;
    }
    if (fileUrl.current && fileUrl.current !== next.sources?.[0]?.url) {
      URL.revokeObjectURL(fileUrl.current);
      fileUrl.current = null;
    }
    setError('');
    setPlaying(false);
    setTime(0);
    setDuration(0);
    setCors(true);
    setItem(next);
    setRefresh(0);
    attempt.current = 0;
    triedAlternative.current = false;
    listening.current = { counted: false, seconds: 0, last: null };
    activateAudio();
    pending.current = { time: 0, play: true };
    setSourceId(mediaSource(next)?.id);
  }

  function openFile(file) {
    if (!file) return;
    const video = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);
    if (!video && !file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|ogg|opus|flac|aac)$/i.test(file.name)) {
      setError('Selecciona un archivo de audio o video compatible.');
      return;
    }
    if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
    fileUrl.current = URL.createObjectURL(file);
    select({
      id: 'local:' + fileUrl.current,
      kind: video ? 'video' : 'audio',
      title: file.name,
      artist: 'Tu dispositivo',
      provider: 'Archivo local',
      sources: [{ id: 'original', label: 'Original', url: fileUrl.current }],
    });
  }

  function changeSource(id) {
    if (sourceId === id) return;
    const element = media.current;
    pending.current = { time: element?.currentTime || 0, play: !!element && !element.paused };
    attempt.current = 0;
    triedAlternative.current = false;
    setCors(true);
    setRefresh(0);
    if (pending.current.play) activateAudio();
    setError('');
    setSourceId(id);
  }

  function retry(element) {
    activateAudio();
    setError('');
    attempt.current = 0;
    triedAlternative.current = false;
    pending.current = { time: element.currentTime || 0, play: true };
    setCors(true);
    setRefresh((value) => value + 1);
  }

  function pause() {
    wantsPlay.current = false;
    clearTimeoutForMedia();
    media.current?.pause();
  }

  function togglePlayback() {
    const element = media.current;
    if (!element) return;
    if (element.error || terminal.current) {
      retry(element);
    } else if (element.paused) {
      setError('');
      activateAudio();
      if (element.ended) {
        listening.current = { counted: false, seconds: 0, last: null };
        element.currentTime = 0;
      }
      play(element);
    } else {
      pause();
    }
  }

  function updateListening(element) {
    setTime(element.currentTime);
    const state = listening.current;
    const now = element.currentTime;
    if (element.seeking) { state.last = null; return; }
    if (!element.paused && state.last !== null) {
      const jump = now - state.last;
      if (jump > 0 && jump <= 2) state.seconds += jump;
    }
    state.last = now;
    if (!state.counted && state.seconds >= listenedThreshold(element.duration)) {
      state.counted = true;
      onListened(item);
    }
  }

  function seek(value) {
    if (media.current && duration) media.current.currentTime = value;
  }

  const mediaProps = {
    ref: media,
    crossOrigin: cors ? 'anonymous' : undefined,
    preload: 'metadata',
    onError: (e) => recover(e.currentTarget),
    onLoadedMetadata: (e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0),
    onTimeUpdate: (e) => updateListening(e.currentTarget),
    onSeeking: () => { listening.current.last = null; },
    onWaiting: (e) => armTimeout(e.currentTarget),
    onPlay: (e) => {
      wantsPlay.current = true;
      setPlaying(true);
      armTimeout(e.currentTarget);
    },
    onPlaying: (e) => {
      if (media.current !== e.currentTarget) return;
      clearTimeoutForMedia();
      setError('');
      onReady(item);
    },
    onPause: (e) => {
      if (e.currentTarget !== media.current) return;
      listening.current.last = null;
      clearTimeoutForMedia();
      if (!e.currentTarget.error && !terminal.current) wantsPlay.current = false;
      setPlaying(false);
    },
    onEnded: () => {
      wantsPlay.current = false;
      clearTimeoutForMedia();
      setPlaying(false);
      onFinished(item);
    },
  };

  return {
    item, source, sources, mediaProps, mediaKey, playing, time, duration, volume,
    setVolume, levels, setLevels, effectsAvailable, error, select, openFile,
    changeSource, togglePlayback, seek, pause, retry: () => media.current && retry(media.current),
  };
}
