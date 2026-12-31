import { useEffect, useRef, useState, type RefObject } from 'react';
import { AudioLines, RotateCcw, Volume2 } from 'lucide-react';
import { findCompatibleAudio, type SonicRendition } from '../utils/audioCompatibility';

const bands = [
  { label: 'Bajo', hz: 80 },
  { label: 'Graves', hz: 250 },
  { label: 'Voz', hz: 1000 },
  { label: 'Presencia', hz: 3500 },
  { label: 'Brillo', hz: 10000 },
];
type Mix = { volume: number; levels: number[] };
const flatMix = (): Mix => ({ volume: 100, levels: bands.map(() => 0) });
const presets = [
  { label: 'Plano', levels: [0, 0, 0, 0, 0] },
  { label: 'Voz clara', levels: [-3, -2, 5, 3, 0] },
  { label: 'Más bajo', levels: [6, 3, 0, 0, 0] },
];
type Graph = {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  filters: BiquadFilterNode[];
  gain: GainNode;
  limiter: DynamicsCompressorNode;
};

function applyMix(graph: Graph, mix: Mix) {
  const time = graph.context.currentTime;
  graph.gain.gain.setTargetAtTime(mix.volume / 100, time, 0.015);
  graph.filters.forEach((filter, index) => filter.gain.setTargetAtTime(mix.levels[index], time, 0.015));
}

export function PlaybackSound({ media, url, alternatives = [], externalVolume }: {
  media: RefObject<HTMLMediaElement | null>;
  url?: string;
  alternatives?: readonly SonicRendition[];
  externalVolume?: (volume: number) => void;
}) {
  const graph = useRef<Graph | null>(null);
  const context = useRef<AudioContext | null>(null);
  const probe = useRef<AbortController | null>(null);
  const [mix, setMix] = useState(flatMix);
  const latest = useRef(mix);
  const [visible, setVisible] = useState(false);
  const [status, setStatus] = useState<'normal' | 'testing' | 'active' | 'unavailable'>('normal');

  useEffect(() => {
    // Settings belong to this player. Apply ordinary volume immediately when a rendition changes.
    setStatus('normal');
    const element = media.current;
    if (element) element.volume = Math.min(1, latest.current.volume / 100);
    return () => {
      probe.current?.abort();
      probe.current = null;
      graph.current?.source.disconnect();
      graph.current?.filters.forEach((filter) => filter.disconnect());
      graph.current?.gain.disconnect();
      graph.current?.limiter.disconnect();
      graph.current = null;
    };
  }, [media, url]);

  useEffect(() => () => { void context.current?.close(); context.current = null; }, []);

  useEffect(() => {
    if (!url) externalVolume?.(Math.min(100, latest.current.volume));
  }, [externalVolume, url]);

  function change(next: Mix) {
    latest.current = next;
    setMix(next);
    if (graph.current) {
      applyMix(graph.current, next);
      void graph.current.context.resume().catch(() => {});
      return;
    }
    const element = media.current;
    if (element) element.volume = Math.min(1, next.volume / 100);
    if (!url) externalVolume?.(Math.min(100, next.volume));
    if (next.volume > 100 || next.levels.some((level) => level !== 0)) {
      if (status !== 'unavailable') void connect();
    } else if (probe.current) {
      probe.current.abort();
      probe.current = null;
      setStatus('normal');
    }
  }

  async function connect() {
    const element = media.current;
    if (!url || !element || probe.current) return;
    const request = new AbortController();
    probe.current = request;
    setStatus('testing');
    try {
      const audioContext = context.current ?? new AudioContext();
      context.current = audioContext;
      // This call must be made from the slider or preset click.
      const resume = audioContext.resume();
      void resume.catch(() => {});
      const compatible = await findCompatibleAudio(element instanceof HTMLVideoElement ? 'video' : 'audio',
        { url }, alternatives, request.signal);
      if (request.signal.aborted || element !== media.current) return;
      if (!compatible) { setStatus('unavailable'); return; }
      await resume;
      if (request.signal.aborted || element !== media.current) return;
      const filters = bands.map(({ hz }) => {
        const filter = audioContext.createBiquadFilter();
        filter.type = 'peaking';
        filter.frequency.value = hz;
        return filter;
      });
      const gain = audioContext.createGain();
      const limiter = audioContext.createDynamicsCompressor();
      limiter.threshold.value = -2;
      limiter.ratio.value = 20;
      const time = element.currentTime;
      const playing = !element.paused;
      const source = audioContext.createMediaElementSource(element);
      source.connect(filters[0]);
      filters.forEach((filter, index) => filter.connect(filters[index + 1] ?? gain));
      gain.connect(limiter).connect(audioContext.destination);
      graph.current = { context: audioContext, source, filters, gain, limiter };
      applyMix(graph.current, latest.current);
      element.volume = 1;
      element.crossOrigin = 'anonymous';
      element.addEventListener('loadedmetadata', () => {
        if (request.signal.aborted || element !== media.current) return;
        if (Number.isFinite(time) && time > 0) element.currentTime = time;
        if (playing) void element.play().catch(() => {});
        else element.pause();
      }, { once: true, signal: request.signal });
      element.src = compatible.url;
      setStatus('active');
    } catch {
      if (!request.signal.aborted) setStatus('unavailable');
    } finally {
      if (probe.current === request && !graph.current) probe.current = null;
    }
  }

  const advanced = Boolean(url);
  const displayVolume = status === 'active' ? mix.volume : Math.min(100, mix.volume);
  return (
    <section className="my-3 rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)]">
      <button type="button" aria-expanded={visible} onClick={() => setVisible(!visible)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="rounded-xl bg-[var(--ytx-surface-2)] p-2"><AudioLines size={20} /></span>
        <span className="flex-1">
          <span className="block font-semibold">Sonido</span>
          <span className="block text-xs text-[var(--ytx-text-muted)]">Volumen y ecualizador</span>
        </span>
        <span className="font-mono text-sm tabular-nums">{displayVolume}%</span>
      </button>
      <div hidden={!visible} className="border-t border-[var(--ytx-border)] px-4 py-4">
        <label className="block">
          <span className="flex items-center gap-2 font-semibold"><Volume2 size={17} /> Volumen</span>
          <input className="my-2 block w-full accent-teal-400" type="range" min={0} max={advanced ? 300 : 100}
            value={advanced ? mix.volume : displayVolume}
            aria-valuetext={`${advanced ? mix.volume : displayVolume}%`}
            disabled={!advanced && !externalVolume}
            onChange={(event) => change({ ...latest.current, volume: Number(event.target.value) })} />
          <span className="flex justify-between text-xs text-[var(--ytx-text-muted)]"><span>0%</span>{advanced && <span>100%</span>}<span>{advanced ? '300%' : '100%'}</span></span>
        </label>
        <div className="mt-4 mb-2 flex items-center justify-between gap-3">
          <span className="font-semibold">Ecualizador</span>
          <button type="button" onClick={() => change(flatMix())} className="flex items-center gap-1 text-xs underline">
            <RotateCcw size={13} /> Restablecer
          </button>
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          {presets.map(({ label, levels }) => <button key={label} type="button" disabled={!advanced}
            aria-pressed={levels.every((value, i) => value === mix.levels[i])}
            className="rounded-full border border-[var(--ytx-border)] px-3 py-1 text-sm aria-pressed:border-teal-400 aria-pressed:text-teal-400 disabled:opacity-50"
            onClick={() => change({ ...latest.current, levels })}>{label}</button>)}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {bands.map(({ label, hz }, index) => (
            <label key={hz} className="rounded-xl bg-[var(--ytx-surface-2)] px-3 py-2 text-sm">
              <span className="flex justify-between gap-2"><span>{label} <small>{hz} Hz</small></span><span>{mix.levels[index]} dB</span></span>
              <input className="mt-1 block w-full accent-teal-400" type="range" min={-10} max={10}
                aria-label={label} value={mix.levels[index]} disabled={!advanced} onChange={(event) => {
                  const levels = [...latest.current.levels];
                  levels[index] = Number(event.target.value);
                  change({ ...latest.current, levels });
                }} />
            </label>
          ))}
        </div>
        <p className="mt-3 text-xs text-[var(--ytx-text-muted)]" role="status">
          {status === 'testing' ? 'Buscando una pista compatible…'
            : status === 'unavailable' ? 'El navegador no permite procesar esta pista. Sigue sonando con el volumen normal. Prueba otra calidad o usa la app Android.'
            : status === 'active' ? 'Ecualización activa.'
            : !advanced ? 'El ecualizador y la amplificación necesitan una pista directa compatible.'
            : 'Sube el volumen gradualmente cuando pases del 100%.'}
        </p>
        {status === 'unavailable' && <button type="button" onClick={() => void connect()}
          className="mt-2 text-xs underline">Probar otra vez</button>}
      </div>
    </section>
  );
}
