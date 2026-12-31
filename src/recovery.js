export function recoveryStep(attempt, url) {
  if (!/^https:\/\//.test(url || '')) return null;
  if (attempt === 0) return { cors: false, refresh: false };
  if (attempt === 1) return { cors: false, refresh: true };
  return null;
}

export function listenedThreshold(duration) {
  return Number.isFinite(duration) && duration > 0 ? Math.min(20, duration * 0.6) : 20;
}
