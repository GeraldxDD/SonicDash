export function recoveryStep(attempt, url) {
  if (!/^https:\/\//.test(url || '')) return null;
  if (attempt === 0) return { cors: false, refresh: false };
  if (attempt === 1) return { cors: false, refresh: true };
  return null;
}

export function listenedThreshold(duration) {
  return Number.isFinite(duration) && duration > 0 ? Math.min(20, duration * 0.6) : 20;
}

export function fallbackRendition(sources, current, canPlay) {
  const candidates = sources.filter(({ id, type }) => id !== current.id && (!type || canPlay(type)));
  return candidates.filter(({ height }) => height && (!current.height || height < current.height))
    .sort((a, b) => b.height - a.height)[0] || candidates.find(({ id }) => id === 'original') || candidates[0];
}
