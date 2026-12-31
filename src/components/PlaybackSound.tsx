import { useEffect, useRef, useState, type RefObject } from 'react';

const bands = [60, 250, 1000, 4000, 12000];
type Graph = {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  filters: BiquadFilterNode[];
  gain: GainNode;
};

export function PlaybackSound({ media, url }: {
  media: RefObject<HTMLMediaElement | null>;
  url?: string;
}) {
  const graph = useRef<Graph | null>(null);
  const request = useRef<AbortController | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [volume, setVolume] = useState(100);
  const [eq, setEq] = useState(() => bands.map(() => 0));

  useEffect(() => {
    setEnabled(false);
    setBusy(false);
    setMessage('');
    setVolume(100);
    setEq(bands.map(() => 0));
    return () => {
      request.current?.abort();
      const active = graph.current;
      graph.current = null;
      if (active) {
        // The player replaces its element whenever the stream URL changes.
        active.source.disconnect();
        void active.context.close();
      }
    };
  }, [url]);

  useEffect(() => {
    if (!graph.current) return;
    graph.current.gain.gain.value = volume / 100;
    graph.current.filters.forEach((filter, i) => { filter.gain.value = eq[i]; });
  }, [volume, eq]);

  async function enable() {
    const el = media.current;
    if (!el || !url || busy) return;
    const controller = new AbortController();
    request.current = controller;
    let context: AudioContext | undefined;
    setBusy(true);
    try {
      context = new AudioContext();
      // Resume during the user action, before waiting for the source probe.
      const resume = context.resume();
      void resume.catch(() => {});
      const response = await fetch(url, {
        mode: 'cors',
        headers: { Range: 'bytes=0-0' },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4500)]),
      });
      void response.body?.cancel().catch(() => {});
      if (controller.signal.aborted || media.current !== el) return;
      if (!response.ok) throw new Error('Audio source unavailable');
      await resume;
      if (controller.signal.aborted || media.current !== el) return;
      const time = el.currentTime;
      const playing = !el.paused;
      const source = context.createMediaElementSource(el);
      const filters = bands.map((hz) => {
        const filter = context!.createBiquadFilter();
        filter.type = 'peaking';
        filter.frequency.value = hz;
        return filter;
      });
      const gain = context.createGain();
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -2;
      limiter.ratio.value = 20;
      source.connect(filters[0]);
      filters.forEach((filter, i) => filter.connect(filters[i + 1] || gain));
      gain.connect(limiter).connect(context.destination);
      graph.current = { context, source, filters, gain };
      el.crossOrigin = 'anonymous';
      el.addEventListener('loadedmetadata', () => {
        if (controller.signal.aborted) return;
        if (Number.isFinite(time) && time > 0) el.currentTime = time;
        if (playing) void el.play().catch(() => {});
      }, { once: true, signal: controller.signal });
      el.load();
      setEnabled(true);
    } catch {
      if (!controller.signal.aborted) setMessage('Esta fuente no admite amplificación ni ecualizador.');
    } finally {
      if (context && graph.current?.context !== context) void context.close();
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <details className="my-2 rounded-xl border border-[var(--ytx-border)] px-3 py-2">
      <summary className="cursor-pointer">Volumen y ecualizador</summary>
      {!enabled ? (
        <div className="flex flex-wrap items-center gap-2">
        <span className="mt-2 rounded-lg border px-2">100%</span>
        <button type="button" className="mt-2 underline" disabled={!url || busy}
          onClick={() => void enable()}>
          {busy ? 'Comprobando audio…' : 'Activar 300% y ecualizador'}
        </button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-3">
          {[100, 300].map((level) => (
            <button type="button" className="rounded-lg border px-2" key={level}
              aria-pressed={volume === level} onClick={() => setVolume(level)}>{level}%</button>
          ))}
          {bands.map((hz, i) => (
            <label className="flex flex-col text-xs" key={hz}>
              {hz} Hz ({eq[i]} dB)
              <input type="range" min={-10} max={10} value={eq[i]} aria-label={hz + ' Hz'}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  setEq((current) => current.map((v, j) => i === j ? value : v));
                }} />
            </label>
          ))}
        </div>
      )}
      {!url && <p className="text-sm">Disponible con reproducción directa.</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
    </details>
  );
}
