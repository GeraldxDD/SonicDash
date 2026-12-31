import type { VideoItem } from '../types';

export function artistKey(name: string) {
  return name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/(?:\s*-\s*topic|vevo)$/, '').replace(/[^\p{L}\p{N}]/gu, '');
}

export function sameArtist(item: VideoItem, candidates: VideoItem[]) {
  const key = artistKey(item.channel);
  if (!key || ['youtube', 'youtubecreator'].includes(key)) return [];
  return [...new Map(candidates.filter((entry) => entry.id !== item.id &&
    ((item.channelId && entry.channelId === item.channelId) || artistKey(entry.channel) === key))
    .map((entry) => [entry.id, entry])).values()];
}

export function initialVideoHeight(network?: { saveData?: boolean; effectiveType?: string; type?: string; downlink?: number }) {
  if (network?.saveData || network?.type === 'cellular' || ['slow-2g', '2g', '3g'].includes(network?.effectiveType ?? '') ||
      (typeof network?.downlink === 'number' && network.downlink > 0 && network.downlink < 2)) return 360;
  return 720;
}

export function belongsToArtist(item: VideoItem, artist: string, channelId?: string) {
  const key = artistKey(artist);
  if (!key || ['youtube', 'youtubecreator'].includes(key)) return false;
  const creditedArtist = item.title.split(/\s*[-–—]\s+/)[0];
  return Boolean(channelId && channelId === item.channelId) || artistKey(item.channel) === key ||
    (creditedArtist !== item.title && artistKey(creditedArtist) === key);
}

export function nextInArtistList(items: VideoItem[], currentId: string, exclude: string[]) {
  const position = items.findIndex((item) => item.id === currentId);
  const blocked = new Set(exclude);
  return items.slice(position + 1).find((item) => !blocked.has(item.id));
}
