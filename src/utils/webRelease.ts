import type { NavTab, VideoItem } from '../types';
import type { AlbumSession } from './musicCatalog';

export const UPDATE_CHECKPOINT = 'sonicdash_web_update_v1';
export type WebRelease = { buildId: string; assets: string[] };
export type WebCheckpoint = {
  version: string;
  previousVersion?: string;
  tab: NavTab;
  query: string;
  queue?: VideoItem[];
  artistAnchor?: VideoItem;
  albumSession?: AlbumSession;
  media?: { item: VideoItem; time: number; playing: boolean; music: boolean; expanded: boolean };
};

export function parseWebRelease(value: unknown): WebRelease | undefined {
  if (!value || typeof value !== 'object') return;
  const { buildId, assets } = value as Partial<WebRelease>;
  if (typeof buildId !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(buildId)) return;
  if (!Array.isArray(assets) || assets.length === 0 || assets.length > 100 ||
      assets.some((asset) => typeof asset !== 'string' || !/^assets\/[\w.-]+\.(?:m?js|css)$/.test(asset))) return;
  return { buildId, assets };
}

export function takeWebCheckpoint(buildId: string): WebCheckpoint | undefined {
  try {
    const raw = sessionStorage.getItem(UPDATE_CHECKPOINT);
    if (!raw) return;
    const saved = JSON.parse(raw) as Omit<WebCheckpoint, 'tab'> & { tab: string; savedAt: number };
    if (!Number.isFinite(saved.savedAt) || Date.now() - saved.savedAt > 15 * 60_000) {
      sessionStorage.removeItem(UPDATE_CHECKPOINT);
      return;
    }
    if (saved.version !== buildId && (!saved.previousVersion || saved.previousVersion === buildId)) return;
    sessionStorage.removeItem(UPDATE_CHECKPOINT);
    if (!['home', 'music', 'shorts', 'library', 'saved'].includes(saved.tab) || typeof saved.query !== 'string') return;
    if (saved.media && (!saved.media.item || !/^[\w-]{11}$/.test(saved.media.item.id) ||
      !Number.isFinite(saved.media.time) || saved.media.time < 0)) return;
    const queue = Array.isArray(saved.queue) && saved.queue.length <= 16
      ? saved.queue.filter((item) => item && /^[\w-]{11}$/.test(item.id))
      : undefined;
    const artistAnchor = saved.artistAnchor && /^[\w-]{11}$/.test(saved.artistAnchor.id) &&
      typeof saved.artistAnchor.title === 'string' && typeof saved.artistAnchor.channel === 'string'
      ? saved.artistAnchor : undefined;
    const session = saved.albumSession;
    const albumSession = session && Number.isSafeInteger(session.album?.id) && typeof session.album?.title === 'string' &&
      Array.isArray(session.tracks) && session.tracks.length <= 200 && Number.isInteger(session.index) &&
      session.index >= 0 && session.index < session.tracks.length && session.tracks.every((track) =>
        track && Number.isSafeInteger(track.id) && typeof track.artist === 'string' && typeof track.title === 'string')
      ? session : undefined;
    return { ...saved, tab: saved.tab === 'library' ? 'library' : 'home', queue, artistAnchor, albumSession };
  } catch { return; }
}

export function saveWebCheckpoint(snapshot: WebCheckpoint) {
  try {
    sessionStorage.setItem(UPDATE_CHECKPOINT, JSON.stringify({ ...snapshot, savedAt: Date.now() }));
    return true;
  } catch { return false; }
}
