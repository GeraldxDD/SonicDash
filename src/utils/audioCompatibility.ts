export type SonicRendition = { url: string; label?: string };

/** Let the media engine test CORS and decoding. A JavaScript Range fetch can
 * fail even when a crossOrigin media element is allowed to use the file. */
function probeMedia(tag: 'audio' | 'video', url: string, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) { resolve(false); return; }
    const probe = document.createElement(tag);
    probe.preload = 'metadata';
    probe.crossOrigin = 'anonymous';
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      probe.removeEventListener('error', cancel);
      probe.removeEventListener('loadedmetadata', success);
      probe.removeAttribute('src');
      probe.load();
      resolve(ok);
    };
    const cancel = () => finish(false);
    const success = () => finish(true);
    const timer = setTimeout(cancel, 2500);
    signal.addEventListener('abort', cancel, { once: true });
    probe.addEventListener('error', cancel, { once: true });
    probe.addEventListener('loadedmetadata', success, { once: true });
    probe.src = url;
    probe.load();
  });
}

export async function findCompatibleAudio(
  tag: 'audio' | 'video',
  current: SonicRendition,
  alternatives: readonly SonicRendition[],
  signal: AbortSignal,
): Promise<SonicRendition | undefined> {
  if (await probeMedia(tag, current.url, signal)) return current;
  if (signal.aborted) return;
  const urls = new Set([new URL(current.url, location.href).href]);
  const candidates = alternatives.filter(({ url }) => {
    const key = new URL(url, location.href).href;
    if (urls.has(key)) return false;
    urls.add(key);
    return true;
  }).slice(0, 3);
  const matched = await Promise.all(candidates.map((item) => probeMedia(tag, item.url, signal)));
  return candidates[matched.indexOf(true)];
}
