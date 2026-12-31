import { alternateVersion, searchKey } from './matching.js';

export const SMART_KEY = 'musicdash.smart';
const LIMIT = 30;

export function eligibleTrack(track) {
  return track?.kind === 'audio' && !track.audioOnly && !track.id?.startsWith('local:') &&
    track.sources?.length > 0 && !alternateVersion(track.title);
}

export function rememberPlay(history, track, query) {
  const term = searchKey(query);
  if (!eligibleTrack(track)) return history;
  const previous = history.find((entry) => entry.track.id === track.id);
  if (!term && !previous) return history;
  return [{ track, query: term || previous.query, plays: (previous?.plays || 0) + 1 },
    ...history.filter((entry) => entry.track.id !== track.id)].slice(0, LIMIT);
}

export function smartSelection(history) {
  return history.filter(({ track, plays }) => eligibleTrack(track) && plays >= 2)
    .sort((a, b) => b.plays - a.plays).map(({ track }) => track);
}

export function nextTrack(queue, history, currentId, visited, personalize = true) {
  const index = queue.findIndex(({ id }) => id === currentId);
  const ordered = index < 0 ? queue : queue.slice(index + 1);
  const ranked = personalize ? smartSelection(history) : [];
  return [...ranked, ...ordered].find((track) =>
    track?.kind === 'audio' && track.sources?.length && track.id !== currentId && !visited.has(track.id));
}
