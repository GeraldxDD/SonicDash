import { useEffect, useRef, useState } from 'react';
import { bestSource } from './catalog.js';
import { createMixer, presets } from './audio.js';

function mediaSource(item) {
  const probe = document.createElement('video');
  return bestSource(item.sources, (type) => probe.canPlayType(type));
}

export function usePlayer({ onStarted, onFinished }) {
  const media = useRef(null);
  const started = useRef(null);
  const context = useRef(null);
  const mixer = useRef(null);
  const pending = useRef(null);
  const fileUrl = useRef(null);
  const [item, setItem] = useState(null);
  const [sourceId, setSourceId] = useState(null);
  const [cors, setCors] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(100);
  const [levels, setLevels] = useState(presets.Plano);
  const [error, setError] = useState('');
  const sources = item?.sources;
  const source = sources?.find(({ id }) => id === sourceId);
  const mediaKey = source ? item.id + ':' + cors : '';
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

  function play(element) {
    const request = element.play();
    request?.catch((result) => {
      if (result.name === 'NotAllowedError' && media.current === element) {
        setError('Pulsa reproducir para iniciar el audio.');
      }
    });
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
    element.src = source.url;
    const start = pending.current;
    pending.current = null;
    function restoreTime() {
      if (start?.time) element.currentTime = Math.min(start.time, element.duration || start.time);
    }
    element.addEventListener('loadedmetadata', restoreTime, { once: true });
    if (start?.play) play(element);
    return () => {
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
      setError('');
      activateAudio();
      play(element);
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
    started.current = null;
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
    if (pending.current.play) activateAudio();
    setError('');
    setSourceId(id);
  }

  function togglePlayback() {
    const element = media.current;
    if (!element) return;
    if (element.paused) {
      setError('');
      activateAudio();
      play(element);
    } else {
      element.pause();
    }
  }

  function onError(event) {
    const element = event.currentTarget;
    if (!element.getAttribute('src')) return;
    if (cors && source?.url.startsWith('https:')) {
      pending.current = { time: element.currentTime, play: true };
      setCors(false);
      return;
    }
    setPlaying(false);
    setError('No se pudo reproducir este archivo. Prueba otra calidad o abre el enlace de origen.');
  }

  function seek(value) {
    if (media.current && duration) media.current.currentTime = value;
  }

  const mediaProps = {
    ref: media,
    crossOrigin: cors ? 'anonymous' : undefined,
    preload: 'metadata',
    onError,
    onLoadedMetadata: (e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0),
    onTimeUpdate: (e) => setTime(e.currentTarget.currentTime),
    onPlay: () => setPlaying(true),
    onPlaying: () => {
      if (started.current !== item?.id) {
        started.current = item?.id;
        onStarted(item);
      }
    },
    onPause: () => setPlaying(false),
    onEnded: () => {
      setPlaying(false);
      onFinished(item);
    },
  };

  return {
    item, source, sources, mediaProps, mediaKey, playing, time, duration, volume,
    setVolume, levels, setLevels, effectsAvailable, error, select, openFile,
    changeSource, togglePlayback, seek, pause: () => media.current?.pause(),
  };
}
