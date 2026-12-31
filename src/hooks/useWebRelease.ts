import { useEffect, useRef, useState } from 'react';
import { parseWebRelease, saveWebCheckpoint, type WebCheckpoint, type WebRelease } from '../utils/webRelease';

declare const __SONICDASH_BUILD_ID__: string;
export const WEB_BUILD_ID = __SONICDASH_BUILD_ID__;
const POLL_MS = 3 * 60_000;

export function useWebRelease(snapshot: (version: string) => WebCheckpoint, canReload: () => boolean) {
  const [state, setState] = useState<'idle' | 'loading' | 'ready'>('idle');
  const pending = useRef<WebRelease | undefined>(undefined);
  const active = useRef(false);
  const snapshotRef = useRef(snapshot);
  const canReloadRef = useRef(canReload);
  snapshotRef.current = snapshot;
  canReloadRef.current = canReload;

  function apply() {
    const ready = pending.current;
    if (!ready || active.current) return;
    const saved = { ...snapshotRef.current(ready.buildId), previousVersion: WEB_BUILD_ID };
    // Do not sacrifice a playback checkpoint if browser storage is unavailable.
    if (!saveWebCheckpoint(saved) && saved.media) return;
    active.current = true;
    const target = new URL(location.href);
    target.searchParams.set('sd-build', ready.buildId);
    location.replace(target);
  }

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const abort = new AbortController();
    const base = new URL(import.meta.env.BASE_URL, location.href);
    let checking = false;
    let lastCheck = 0;

    async function check() {
      if (checking || active.current || Date.now() - lastCheck < 30_000) return;
      checking = true;
      lastCheck = Date.now();
      const request = new AbortController();
      const cancel = () => request.abort();
      const timeout = window.setTimeout(cancel, 20_000);
      abort.signal.addEventListener('abort', cancel, { once: true });
      const signal = request.signal;
      try {
        const response = await fetch(new URL('version.json', base), { cache: 'no-store', redirect: 'error', signal });
        if (!response.ok) return;
        const next = parseWebRelease(await response.json());
        if (!next || next.buildId === WEB_BUILD_ID || next.buildId === pending.current?.buildId) return;
        setState('loading');
        await Promise.all(next.assets.map(async (asset) => {
          const result = await fetch(new URL(asset, base), { cache: 'reload', redirect: 'error', signal });
          if (!result.ok || result.headers.get('content-type')?.includes('text/html')) throw new Error('Asset unavailable');
          await result.arrayBuffer();
        }));
        pending.current = next;
        setState('ready');
      } catch {
        if (!abort.signal.aborted) setState(pending.current ? 'ready' : 'idle');
      } finally {
        window.clearTimeout(timeout);
        abort.signal.removeEventListener('abort', cancel);
        checking = false;
      }
    }

    const target = new URL(location.href);
    if (target.searchParams.get('sd-build') === WEB_BUILD_ID) {
      target.searchParams.delete('sd-build');
      history.replaceState(history.state, '', target);
    }
    const visibility = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', visibility);
    const timer = window.setInterval(() => { void check(); }, POLL_MS);
    void check();
    return () => {
      abort.abort();
      document.removeEventListener('visibilitychange', visibility);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (state !== 'ready') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && canReloadRef.current()) apply();
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [state]);

  return { state, apply };
}
