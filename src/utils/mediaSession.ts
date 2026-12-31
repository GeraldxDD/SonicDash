import type { VideoItem } from '../types';

let owner: HTMLMediaElement | undefined;

// Register only the element that is actually playing; opening a list doesn't claim the session.
export function claimMediaSession(element: HTMLMediaElement, item: VideoItem) {
  if (!navigator.mediaSession || !('MediaMetadata' in window)) return;
  owner = element;
  const session = navigator.mediaSession;
  session.metadata = new MediaMetadata({
    title: item.title,
    artist: item.channel,
    artwork: item.thumbnail ? [{ src: item.thumbnail }] : [],
  });
  session.playbackState = 'playing';
  session.setActionHandler('play', () => { void element.play().catch(() => {}); });
  session.setActionHandler('pause', () => element.pause());
}

export function pauseMediaSession(element: HTMLMediaElement) {
  if (owner === element) navigator.mediaSession.playbackState = 'paused';
}

export function releaseMediaSession(element: HTMLMediaElement | null) {
  if (!element || owner !== element) return;
  owner = undefined;
  const session = navigator.mediaSession;
  session.setActionHandler('play', null);
  session.setActionHandler('pause', null);
  session.playbackState = 'none';
  session.metadata = null;
}
