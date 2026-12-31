import { searchKey } from './catalog.js';

export const SMART_KEY = 'musicdash.smart';
const LIMIT = 30;

export function rememberPlay(history, track, query) {
  const term = searchKey(query);
  if (track.kind !== 'audio' || !term || track.id.startsWith('local:')) return history;
  const previous = history.find((entry) => entry.track.id === track.id);
  return [{ track, query: term, plays: (previous?.plays || 0) + 1 },
    ...history.filter((entry) => entry.track.id !== track.id)].slice(0, LIMIT);
}

export function smartSelection(history, currentId) {
  const queryCounts = new Map();
  for (const { query, plays } of history) queryCounts.set(query, (queryCounts.get(query) || 0) + plays);
  return [...history].sort((a, b) => b.plays - a.plays || queryCounts.get(b.query) - queryCounts.get(a.query))
    .map(({ track }) => track).filter(({ id }) => id !== currentId);
}
